import { existsSync, mkdirSync, mkdtempSync, rmSync, truncateSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { BLOCK, BlockCache } from '../../../../src/main/modules/playback/block-cache'
import { CacheIndex } from '../../../../src/main/modules/playback/cache-index'
import { CACHE_LIMIT_DEFAULT_BYTES } from '../../../../src/main/modules/playback/cache-limit'
import type { MediaHandle } from '../../../../src/main/modules/telegram'
import { Settings } from '../../../../src/main/platform/settings'

const SIZE = 2.5 * BLOCK
const source = Buffer.alloc(SIZE)
for (let i = 0; i < SIZE; i++) source[i] = i % 251
const block = (i: number): Buffer => source.subarray(i * BLOCK, (i + 1) * BLOCK)

const media = (): MediaHandle & { fetchBlock: ReturnType<typeof vi.fn> } => ({
  sizeBytes: SIZE,
  mimeType: 'video/mp4',
  fetchBlock: vi.fn(async (i: number) => Buffer.from(block(i)))
})

let dir: string
let db: Db
let index: CacheIndex
let settings: Settings
let cache: BlockCache
let clock: number

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'blocks-'))
  db = openDatabase(':memory:')
  index = new CacheIndex(db)
  settings = new Settings(db)
  cache = new BlockCache(dir, index, settings)
  clock = 1000
  vi.spyOn(Date, 'now').mockImplementation(() => ++clock)
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const file = (id: string): string => join(dir, `${id}.bin`)
const present = (id: string): number[] => [...(index.get(id)?.present ?? [])]

describe('BlockCache.getBlock', () => {
  it('downloads once and serves the same bytes from disk', async () => {
    const src = media()
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect(src.fetchBlock).toHaveBeenCalledTimes(1)
  })

  it('shares one download between concurrent requests', async () => {
    const src = media()
    const got = await Promise.all([1, 1, 1].map((i) => cache.getBlock('a', src, i)))
    expect(src.fetchBlock).toHaveBeenCalledTimes(1)
    expect(got.every((b) => b.equals(block(1)))).toBe(true)
  })

  it('keeps the last block short and tracks cached bytes', async () => {
    const src = media()
    expect((await cache.getBlock('a', src, 2)).length).toBe(524288)
    expect((await cache.getBlock('a', src, 2)).length).toBe(524288)
    expect(index.get('a')).toMatchObject({ totalBlocks: 3, bytesCached: 524288 })
    expect(present('a')).toEqual([0, 0, 1])
  })

  it('keeps every block when different ones download concurrently', async () => {
    const src = media()
    await Promise.all([2, 0, 1].map((i) => cache.getBlock('a', src, i)))
    expect(present('a')).toEqual([1, 1, 1])
    expect(index.get('a')?.bytesCached).toBe(SIZE)
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect(src.fetchBlock).toHaveBeenCalledTimes(3)
  })

  it('does not mark a failed download and retries it next time', async () => {
    const src = media()
    src.fetchBlock.mockRejectedValueOnce(new Error('offline'))
    const results = await Promise.allSettled([
      cache.getBlock('a', src, 0),
      cache.getBlock('a', src, 0)
    ])
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(index.get('a')).toBeNull()
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect(src.fetchBlock).toHaveBeenCalledTimes(2)
  })

  it('rejects a short download without caching it', async () => {
    const src = media()
    src.fetchBlock.mockResolvedValueOnce(Buffer.alloc(10))
    await expect(cache.getBlock('a', src, 0)).rejects.toThrow('block 0')
    expect(index.get('a')).toBeNull()
  })

  it('rejects an index outside the media', async () => {
    const src = media()
    await expect(cache.getBlock('a', src, 3)).rejects.toThrow(RangeError)
    expect(src.fetchBlock).not.toHaveBeenCalled()
  })

  it('serves a block that could not be written (disk full) without marking it', async () => {
    mkdirSync(file('a')) // a directory where the cache file should go
    const src = media()
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect(index.get('a')).toBeNull()
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect(src.fetchBlock).toHaveBeenCalledTimes(2)
  })

  it('serves a downloaded block when the index cannot be saved', async () => {
    vi.spyOn(index, 'put').mockImplementation(() => {
      throw new Error('SQLITE_FULL')
    })
    expect((await cache.getBlock('a', media(), 1)).equals(block(1))).toBe(true)
  })

  it('reuses blocks after reopening', async () => {
    await cache.getBlock('a', media(), 1)
    const src = media()
    const got = await new BlockCache(dir, index, settings).getBlock('a', src, 1)
    expect(got.equals(block(1))).toBe(true)
    expect(src.fetchBlock).not.toHaveBeenCalled()
  })

  it('refetches when the file is gone, trusting no other block', async () => {
    const src = media()
    await cache.getBlock('a', src, 0)
    await cache.getBlock('a', src, 1)
    unlinkSync(file('a'))
    // writing block 2 recreates the file with zeros where 0 and 1 were
    await cache.getBlock('a', src, 2)
    expect(present('a')).toEqual([0, 0, 1])
    expect((await cache.getBlock('a', src, 0)).equals(block(0))).toBe(true)
    expect(src.fetchBlock).toHaveBeenCalledTimes(4)
  })

  it('refetches a truncated block and keeps the intact one', async () => {
    const src = media()
    await cache.getBlock('a', src, 0)
    await cache.getBlock('a', src, 1)
    truncateSync(file('a'), BLOCK + 100)
    expect((await cache.getBlock('a', src, 1)).equals(block(1))).toBe(true)
    await cache.getBlock('a', src, 0)
    expect(src.fetchBlock).toHaveBeenCalledTimes(3)
  })
})

describe('BlockCache.prefetch', () => {
  it('downloads the following blocks, stopping at the end', async () => {
    const src = media()
    cache.prefetch('a', src, 1, 4)
    await vi.waitFor(() => expect(present('a')).toEqual([0, 1, 1]))
    expect(src.fetchBlock).toHaveBeenCalledTimes(2)
  })

  it('swallows download errors', async () => {
    const src = media()
    src.fetchBlock.mockRejectedValue(new Error('offline'))
    // an unhandled rejection would fail the vitest run
    cache.prefetch('a', src, 0, 2)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(index.get('a')).toBeNull()
  })
})

describe('BlockCache.enforceLimit', () => {
  const fill = async (): Promise<void> => {
    for (const id of ['a', 'b']) {
      await cache.getBlock(id, media(), 0)
      await cache.getBlock(id, media(), 1)
    }
  }
  const kept = (): string[] => index.listByLastAccess().map((e) => e.lessonId)

  it('removes the least recently used lesson', async () => {
    settings.set('cache.limitBytes', String(2 * BLOCK))
    await fill()
    cache.enforceLimit()
    expect(kept()).toEqual(['b'])
    expect(existsSync(file('a'))).toBe(false)
    expect(existsSync(file('b'))).toBe(true)
  })

  it('never removes the active lesson', async () => {
    settings.set('cache.limitBytes', String(2 * BLOCK))
    await fill()
    cache.setActive('a')
    cache.enforceLimit()
    expect(kept()).toEqual(['a'])
    expect(existsSync(file('b'))).toBe(false)
  })

  it('defaults to 5 GiB', async () => {
    await fill()
    cache.enforceLimit()
    expect(kept()).toEqual(['a', 'b'])
    const entry = index.get('a')!
    index.put({ ...entry, bytesCached: CACHE_LIMIT_DEFAULT_BYTES - 2 * BLOCK + 1 })
    cache.enforceLimit()
    expect(kept()).toEqual(['b'])
  })

  it('usa o limite padrão único quando não há setting', async () => {
    expect(CACHE_LIMIT_DEFAULT_BYTES).toBe(5368709120)
    await cache.getBlock('a', media(), 0)
    cache.enforceLimit()
    expect(kept()).toEqual(['a'])
  })

  it('stays consistent when a lesson is evicted during a download', async () => {
    settings.set('cache.limitBytes', '0')
    await cache.getBlock('a', media(), 0)
    const pending = cache.getBlock('a', media(), 1)
    cache.enforceLimit()
    expect((await pending).equals(block(1))).toBe(true)
    expect(present('a')).toEqual([0, 1, 0])
    expect(index.get('a')?.bytesCached).toBe(BLOCK)
  })
})

describe('BlockCache.close', () => {
  it('depois de close, um download em curso não toca disco nem índice', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const src = media()
    src.fetchBlock.mockImplementationOnce(async (i: number) => {
      await gate
      return Buffer.from(block(i))
    })
    const pending = cache.getBlock('a', src, 0)
    cache.close()
    const get = vi.spyOn(index, 'get')
    const put = vi.spyOn(index, 'put')
    release()
    expect((await pending).equals(block(0))).toBe(true)
    expect(existsSync(file('a'))).toBe(false)
    expect(get).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
  })

  it('getBlock depois de close rejeita com CACHE_CLOSED', async () => {
    cache.close()
    const get = vi.spyOn(index, 'get')
    await expect(cache.getBlock('a', media(), 0)).rejects.toThrow('CACHE_CLOSED')
    expect(get).not.toHaveBeenCalled()
  })

  it('prefetch depois de close não baixa nada', () => {
    const src = media()
    cache.close()
    cache.prefetch('a', src, 0, 3)
    expect(src.fetchBlock).not.toHaveBeenCalled()
  })

  it('enforceLimit depois de close não lê o banco', () => {
    cache.close()
    const list = vi.spyOn(index, 'listByLastAccess')
    const setting = vi.spyOn(settings, 'get')
    cache.enforceLimit()
    expect(list).not.toHaveBeenCalled()
    expect(setting).not.toHaveBeenCalled()
  })
})
