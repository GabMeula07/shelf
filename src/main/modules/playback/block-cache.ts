import {
  closeSync,
  constants,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  statSync,
  writeSync
} from 'node:fs'
import { join } from 'node:path'
import type { CacheEntry, CacheIndex } from './cache-index'
import { CACHE_LIMIT_DEFAULT_BYTES, CACHE_LIMIT_SETTING } from './cache-limit'
import type { MediaHandle } from '../telegram'
import type { Settings } from '../../platform/settings'

export const BLOCK = 1048576

const blockLength = (sizeBytes: number, index: number): number =>
  Math.min(BLOCK, sizeBytes - index * BLOCK)

const fileSize = (path: string): number => statSync(path, { throwIfNoEntry: false })?.size ?? 0

// Disk work is synchronous on purpose: write-then-mark and eviction can never interleave.
export class BlockCache {
  private readonly pending = new Map<string, Promise<Buffer>>()
  private active: string | null = null
  // after close nothing reads or writes the index: the database may already be closed
  private closed = false

  constructor(
    private readonly dir: string,
    private readonly index: CacheIndex,
    private readonly settings: Pick<Settings, 'get'>,
    // aulas fixadas por um módulo offline: ficam fora do limite
    private readonly pinned: () => ReadonlySet<string> = () => new Set()
  ) {
    mkdirSync(dir, { recursive: true })
  }

  async getBlock(lessonId: string, src: MediaHandle, index: number): Promise<Buffer> {
    if (!Number.isInteger(index) || index < 0 || index * BLOCK >= src.sizeBytes) {
      throw new RangeError(`block ${index} is outside the media`)
    }
    if (this.closed) throw new Error('CACHE_CLOSED')
    const key = `${lessonId}:${index}`
    let request = this.pending.get(key)
    if (!request) {
      const cached = this.read(lessonId, src.sizeBytes, index)
      if (cached) return cached
      request = this.download(lessonId, src, index).finally(() => this.pending.delete(key))
      this.pending.set(key, request)
    }
    return request
  }

  prefetch(lessonId: string, src: MediaHandle, fromIndex: number, count: number): void {
    if (this.closed) return
    const end = Math.min(fromIndex + count, Math.ceil(src.sizeBytes / BLOCK))
    for (let index = fromIndex; index < end; index++) {
      // best effort: the real request for this block will report the error
      this.getBlock(lessonId, src, index).catch(() => {})
    }
  }

  setActive(lessonId: string | null): void {
    this.active = lessonId
  }

  /** Downloads still running finish for whoever waits on them, but leave disk and index alone. */
  close(): void {
    this.closed = true
  }

  limitBytes(): number {
    const setting = Number(this.settings.get(CACHE_LIMIT_SETTING) ?? CACHE_LIMIT_DEFAULT_BYTES)
    return Number.isFinite(setting) ? setting : CACHE_LIMIT_DEFAULT_BYTES
  }

  /** Bytes que contam no limite: o cache de quem assiste, sem as aulas offline. */
  usedBytes(): number {
    const pinned = this.pinned()
    return this.index
      .listByLastAccess()
      .filter((entry) => !pinned.has(entry.lessonId))
      .reduce((sum, entry) => sum + entry.bytesCached, 0)
  }

  /** Apaga o que há em disco da aula, a não ser que ela esteja tocando. */
  remove(lessonId: string): void {
    if (this.closed || lessonId === this.active) return
    rmSync(this.path(lessonId), { force: true })
    this.index.delete(lessonId)
  }

  enforceLimit(): void {
    if (this.closed) return
    const limit = this.limitBytes()
    const pinned = this.pinned()
    const entries = this.index.listByLastAccess().filter((entry) => !pinned.has(entry.lessonId))
    let total = entries.reduce((sum, entry) => sum + entry.bytesCached, 0)
    for (const entry of entries) {
      if (total <= limit) return
      if (entry.lessonId === this.active) continue
      rmSync(this.path(entry.lessonId), { force: true })
      this.index.delete(entry.lessonId)
      total -= entry.bytesCached
    }
  }

  private path(lessonId: string): string {
    return join(this.dir, `${lessonId}.bin`)
  }

  // The index, minus whatever the file no longer holds. Must run before any write:
  // writing past a lost region would fill it with zeros that look like cached blocks.
  private load(lessonId: string, sizeBytes: number): CacheEntry {
    const totalBlocks = Math.ceil(sizeBytes / BLOCK)
    const stored = this.index.get(lessonId)
    const present = new Uint8Array(totalBlocks)
    const onDisk = fileSize(this.path(lessonId))
    let bytesCached = 0
    let lost = false
    if (stored?.sizeBytes === sizeBytes) {
      for (let index = 0; index < totalBlocks; index++) {
        if (!stored.present[index]) continue
        const length = blockLength(sizeBytes, index)
        if (index * BLOCK + length > onDisk) {
          lost = true
          continue
        }
        present[index] = 1
        bytesCached += length
      }
    }
    const entry = { lessonId, sizeBytes, totalBlocks, present, bytesCached, lastAccess: Date.now() }
    if (lost) this.index.put(entry)
    return entry
  }

  private read(lessonId: string, sizeBytes: number, index: number): Buffer | null {
    const entry = this.load(lessonId, sizeBytes)
    if (!entry.present[index]) return null
    const data = Buffer.alloc(blockLength(sizeBytes, index))
    const fd = openSync(this.path(lessonId), 'r')
    try {
      if (readSync(fd, data, 0, data.length, index * BLOCK) !== data.length) return null
    } finally {
      closeSync(fd)
    }
    this.index.put(entry)
    return data
  }

  private async download(lessonId: string, src: MediaHandle, index: number): Promise<Buffer> {
    const data = await src.fetchBlock(index)
    const length = blockLength(src.sizeBytes, index)
    if (data.length !== length) {
      throw new Error(`block ${index}: expected ${length} bytes, got ${data.length}`)
    }
    if (this.closed) return data
    try {
      this.write(lessonId, src.sizeBytes, index, data)
    } catch {
      // disk full or unwritable: the block still plays, it just stays uncached
    }
    return data
  }

  private write(lessonId: string, sizeBytes: number, index: number, data: Buffer): void {
    const length = data.length
    // loaded after the await: other blocks or an eviction may have changed the entry
    const entry = this.load(lessonId, sizeBytes)
    // not 'a+': in append mode Linux ignores the write position
    const fd = openSync(this.path(lessonId), constants.O_WRONLY | constants.O_CREAT)
    try {
      let written = 0
      while (written < length) {
        written += writeSync(fd, data, written, length - written, index * BLOCK + written)
      }
    } finally {
      closeSync(fd)
    }
    // marked only after every byte is on disk
    if (!entry.present[index]) {
      entry.present[index] = 1
      entry.bytesCached += length
    }
    this.index.put(entry)
  }
}
