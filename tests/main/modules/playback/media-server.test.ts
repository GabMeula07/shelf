import { mkdtempSync, rmSync } from 'node:fs'
import { Agent, get, request, type IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CacheIndex } from '../../../../src/main/modules/playback/cache-index'
import { Settings } from '../../../../src/main/platform/settings'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { BLOCK, BlockCache } from '../../../../src/main/modules/playback/block-cache'
import { MediaServer } from '../../../../src/main/modules/playback/media-server'
import type { MediaHandle } from '../../../../src/main/modules/telegram'

const SIZE = 2.5 * BLOCK
const source = Buffer.alloc(SIZE)
for (let i = 0; i < SIZE; i++) source[i] = i % 251

type FakeMedia = MediaHandle & { fetchBlock: ReturnType<typeof vi.fn<MediaHandle['fetchBlock']>> }

const media = (size = SIZE): FakeMedia => ({
  sizeBytes: size,
  mimeType: 'video/mp4',
  fetchBlock: vi.fn(async (i: number): Promise<Buffer> =>
    size === SIZE ? Buffer.from(source.subarray(i * BLOCK, (i + 1) * BLOCK)) : Buffer.alloc(BLOCK)
  )
})

let dir: string
let db: Db
let cache: BlockCache
let server: MediaServer
let src: FakeMedia
let resolve: ReturnType<typeof vi.fn<(id: string) => Promise<MediaHandle>>>

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'media-'))
  db = openDatabase(':memory:')
  cache = new BlockCache(dir, new CacheIndex(db), new Settings(db))
  src = media()
  resolve = vi.fn<(id: string) => Promise<MediaHandle>>(async () => src)
  server = new MediaServer(cache, resolve)
  await server.start()
})

afterEach(async () => {
  await server.stop()
  vi.restoreAllMocks()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const fetchRange = (range?: string, init: RequestInit = {}): Promise<Response> =>
  fetch(server.urlFor('a'), { ...init, headers: range ? { Range: range } : {} })
const bytes = async (res: Response): Promise<Buffer> => Buffer.from(await res.arrayBuffer())
const open = (agent?: Agent): Promise<IncomingMessage> =>
  new Promise((done, fail) => get(server.urlFor('a'), { agent }, done).on('error', fail))
const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 100))

describe('MediaServer ranges', () => {
  it('listens only on 127.0.0.1 with a 32 byte token', () => {
    expect(server.urlFor('a')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v\/a\?t=[0-9a-f]{64}$/)
  })

  it.each([
    ['bytes=0-99', 0, 99],
    ['bytes=2621000-', 2621000, SIZE - 1],
    ['bytes=1048000-1049000', 1048000, 1049000],
    ['bytes=0-', 0, 2 * BLOCK - 1],
    ['bytes=1048577-', 1048577, SIZE - 1],
    ['bytes=2621400-9999999', 2621400, SIZE - 1]
  ])('serves %s', async (range, start, end) => {
    const res = await fetchRange(range)
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes ${start}-${end}/${SIZE}`)
    expect(res.headers.get('content-length')).toBe(String(end - start + 1))
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(res.headers.get('content-type')).toBe('video/mp4')
    expect((await bytes(res)).equals(source.subarray(start, end + 1))).toBe(true)
  })

  it('streams the whole file without a Range header', async () => {
    const res = await fetchRange()
    expect(res.status).toBe(200)
    expect((await bytes(res)).equals(source)).toBe(true)
  })

  it('answers HEAD without fetching', async () => {
    const res = await fetchRange(undefined, { method: 'HEAD' })
    expect(res.headers.get('content-length')).toBe(String(SIZE))
    expect(src.fetchBlock).not.toHaveBeenCalled()
  })

  it.each(['bytes=9999999-', 'bytes=5-2', 'bytes=-5', 'bytes=0-1,3-4', 'items=0-1'])(
    'rejects %s with 416',
    async (range) => {
      const res = await fetchRange(range)
      expect(res.status).toBe(416)
      expect(res.headers.get('content-range')).toBe(`bytes */${SIZE}`)
    }
  )

  it('rejects a wrong token with 403 without resolving', async () => {
    const url = server.urlFor('a').replace(/t=.*/, 't=nope')
    expect((await fetch(url)).status).toBe(403)
    expect(resolve).not.toHaveBeenCalled()
  })

  it('prefetches after the last served block', async () => {
    const prefetch = vi.spyOn(cache, 'prefetch')
    await bytes(await fetchRange('bytes=0-99'))
    await vi.waitFor(() => expect(prefetch).toHaveBeenCalledWith('a', src, 1, 4))
  })
})

describe('MediaServer failures', () => {
  it('memoizes resolve per lesson', async () => {
    await bytes(await fetchRange('bytes=0-9'))
    await bytes(await fetchRange('bytes=0-9'))
    expect(resolve).toHaveBeenCalledTimes(1)
  })

  it('does not memoize a rejected resolve', async () => {
    resolve.mockRejectedValueOnce(new Error('offline'))
    expect((await fetchRange('bytes=0-9')).status).toBe(502)
    expect((await fetchRange('bytes=0-9')).status).toBe(206)
  })

  it('answers 502 when the first block fails', async () => {
    src.fetchBlock.mockRejectedValue(new Error('boom'))
    expect((await fetchRange('bytes=0-9')).status).toBe(502)
  })

  it('cuts the connection when a later block fails', async () => {
    src.fetchBlock.mockImplementation(async (i) => {
      if (i > 0) throw new Error('boom')
      return Buffer.from(source.subarray(0, BLOCK))
    })
    const res = await fetchRange()
    expect(res.status).toBe(200)
    await expect(res.arrayBuffer()).rejects.toThrow()
  })

  it('stops fetching when the client disconnects, and waits for a slow reader', async () => {
    src = media(64 * BLOCK)
    const getBlock = vi.spyOn(cache, 'getBlock')
    const prefetch = vi.spyOn(cache, 'prefetch')
    const res = await open()
    await pause()
    // nothing is being read: backpressure must hold the loop well before the end
    const held = getBlock.mock.calls.length
    expect(held).toBeLessThan(32)
    res.destroy()
    await pause()
    expect(getBlock.mock.calls.length).toBe(held)
    expect(prefetch).not.toHaveBeenCalled()
    expect((await fetchRange('bytes=0-9')).status).toBe(206)
  })

  it('sends nothing more when the client leaves during a fetch', async () => {
    let release!: (data: Buffer) => void
    src.fetchBlock.mockImplementationOnce(() => new Promise<Buffer>((done) => (release = done)))
    const req = request(server.urlFor('a')).on('error', () => {})
    req.end()
    await vi.waitFor(() => expect(src.fetchBlock).toHaveBeenCalled())
    req.destroy()
    await pause()
    release(Buffer.from(source.subarray(0, BLOCK)))
    await pause()
    expect(src.fetchBlock).toHaveBeenCalledTimes(1)
  })

  it('stops with a keep-alive connection and a response in flight', async () => {
    src = media(64 * BLOCK)
    const agent = new Agent({ keepAlive: true })
    const res = await open(agent)
    res.on('error', () => {})
    await server.stop()
    await server.stop()
    agent.destroy()
  })
})
