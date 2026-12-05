import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { MediaHandle } from '../modules/telegram'
import { BLOCK, type BlockCache } from './block-cache'

const HOST = '127.0.0.1'
const PREFETCH_BLOCKS = 4

// Inclusive bounds, or null when the header cannot be satisfied.
function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header)
  if (!match) return null
  const start = Number(match[1])
  // open-ended: stop at the end of the next block, the player asks for the rest
  const last = match[2] ? Number(match[2]) : (Math.floor(start / BLOCK) + 2) * BLOCK - 1
  if (start >= size || last < start) return null
  return { start, end: Math.min(last, size - 1) }
}

// Resolves when the response can take more data, or the client is gone.
function drained(res: ServerResponse): Promise<void> {
  return new Promise((resolve) => {
    if (res.destroyed) return resolve()
    const done = (): void => {
      res.off('drain', done)
      res.off('close', done)
      resolve()
    }
    res.on('drain', done)
    res.on('close', done)
  })
}

export class MediaServer {
  private readonly token = randomBytes(32).toString('hex')
  private readonly handles = new Map<string, Promise<MediaHandle>>()
  private server: Server | null = null

  constructor(
    private readonly cache: BlockCache,
    private readonly resolve: (lessonId: string) => Promise<MediaHandle>
  ) {}

  start(): Promise<void> {
    const server = createServer((req, res) => {
      this.handle(req, res).catch(() => {
        // once headers are out, cutting the socket is the only way to report the failure
        if (res.headersSent) res.destroy()
        else res.writeHead(502).end()
      })
    })
    return new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, HOST, () => {
        server.off('error', reject)
        this.server = server
        resolve()
      })
    })
  }

  urlFor(lessonId: string): string {
    if (!this.server) throw new Error('MEDIA_SERVER_NOT_STARTED')
    const { port } = this.server.address() as AddressInfo
    return `http://${HOST}:${port}/v/${encodeURIComponent(lessonId)}?t=${this.token}`
  }

  stop(): Promise<void> {
    const server = this.server
    if (!server) return Promise.resolve()
    this.server = null
    return new Promise((resolve) => {
      server.close(() => resolve())
      // close() alone waits for keep-alive and streaming connections
      server.closeAllConnections()
    })
  }

  private media(lessonId: string): Promise<MediaHandle> {
    let handle = this.handles.get(lessonId)
    if (!handle) {
      handle = this.resolve(lessonId)
      this.handles.set(lessonId, handle)
      handle.catch(() => this.handles.delete(lessonId))
    }
    return handle
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://${HOST}`)
    if (url.searchParams.get('t') !== this.token) {
      res.writeHead(403).end()
      return
    }
    const id = /^\/v\/([^/]+)$/.exec(url.pathname)?.[1]
    if (!id) {
      res.writeHead(404).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const lessonId = decodeURIComponent(id)
    const src = await this.media(lessonId)
    const size = src.sizeBytes
    const header = req.headers.range
    const range = header === undefined ? null : parseRange(header, size)
    if (header !== undefined && !range) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
      return
    }
    const { start, end } = range ?? { start: 0, end: size - 1 }
    const status = range ? 206 : 200
    const headers = {
      'Accept-Ranges': 'bytes',
      'Content-Type': src.mimeType,
      'Content-Length': end - start + 1,
      ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` })
    }
    if (req.method === 'HEAD') {
      res.writeHead(status, headers).end()
      return
    }

    const lastBlock = Math.floor(end / BLOCK)
    for (let index = Math.floor(start / BLOCK); index <= lastBlock; index++) {
      if (res.destroyed) return
      const block = await this.cache.getBlock(lessonId, src, index)
      if (res.destroyed) return
      // headers wait for the first block, so that its failure can still be a status
      if (!res.headersSent) res.writeHead(status, headers)
      const offset = index * BLOCK
      // a view, not a copy: cached buffers are read-only
      if (!res.write(block.subarray(Math.max(start - offset, 0), end - offset + 1))) {
        await drained(res)
      }
    }
    if (res.destroyed) return
    res.end()
    this.cache.prefetch(lessonId, src, lastBlock + 1, PREFETCH_BLOCKS)
  }
}
