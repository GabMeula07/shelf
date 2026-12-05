import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Api, TelegramClient, helpers } from 'telegram'
import { createGramjsGateway } from '../../../src/main/telegram/gramjs-gateway'
import type { TelegramGateway } from '../../../src/main/telegram/gateway'
import type { PeerRef, RawMessage } from '../../../src/shared/types'

// Nada aqui abre conexão: os métodos de rede do TelegramClient são substituídos.
const MB = 1024 * 1024
const big = helpers.returnBigInt
const peer: PeerRef = { kind: 'channel', id: '123', accessHash: '456' }
const content = Buffer.alloc(2 * MB + 10)
content.forEach((_, i) => (content[i] = i % 251))

function videoMessage(id: number, fileReference = 'ref'): Api.Message {
  const document = new Api.Document({
    id: big(1),
    accessHash: big(2),
    fileReference: Buffer.from(fileReference),
    date: 0,
    mimeType: 'video/mp4',
    size: big(content.length),
    dcId: 4,
    attributes: [
      new Api.DocumentAttributeVideo({ duration: 61, w: 1, h: 1 }),
      new Api.DocumentAttributeFilename({ fileName: 'aula.mp4' })
    ]
  })
  return new Api.Message({
    id,
    peerId: new Api.PeerChannel({ channelId: big(123) }),
    date: 100 + id,
    message: `aula ${id}`,
    media: new Api.MessageMediaDocument({ document })
  })
}

const gateway = (): Promise<TelegramGateway> =>
  createGramjsGateway({ apiId: 1, apiHash: 'fake', session: '' }, () => undefined)

beforeEach(() => {
  vi.spyOn(TelegramClient.prototype, 'connect').mockResolvedValue(true)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('iterHistory', () => {
  it('maps messages and resumes after a flood wait from the last id', async () => {
    vi.useFakeTimers()
    const offsets: (number | undefined)[] = []
    vi.spyOn(TelegramClient.prototype, 'iterMessages').mockImplementation((entity, params) => {
      expect(entity).toBeInstanceOf(Api.InputPeerChannel)
      expect(params?.reverse).toBe(true)
      offsets.push(params?.offsetId)
      return (async function* () {
        if (offsets.length === 1) {
          yield videoMessage(1)
          throw Object.assign(new Error(), { errorMessage: 'FLOOD', seconds: 90 })
        }
        yield new Api.Message({
          id: 2,
          peerId: new Api.PeerChannel({ channelId: big(123) }),
          date: 102,
          message: 'texto'
        })
      })() as never
    })
    const progress: number[] = []
    const out: RawMessage[] = []
    const g = await gateway()
    const done = (async () => {
      for await (const m of g.iterHistory(peer, (n) => progress.push(n))) out.push(m)
    })()
    await vi.advanceTimersByTimeAsync(90_000)
    await done
    expect(offsets).toEqual([0, 1])
    expect(progress).toEqual([1, 2])
    expect(out).toEqual([
      {
        id: 1,
        date: 101,
        text: 'aula 1',
        media: {
          kind: 'video',
          fileName: 'aula.mp4',
          mimeType: 'video/mp4',
          sizeBytes: content.length,
          durationSec: 61
        }
      },
      { id: 2, date: 102, text: 'texto', media: null }
    ])
  })
})

describe('openMedia', () => {
  it('reads 1 MiB blocks and refreshes an expired file reference', async () => {
    let fetches = 0
    vi.spyOn(TelegramClient.prototype, 'getMessages').mockImplementation(
      async () => [videoMessage(7, fetches++ === 0 ? 'old' : 'new')] as never
    )
    vi.spyOn(TelegramClient.prototype, 'getSender').mockResolvedValue({ dcId: 4 } as never)
    vi.spyOn(TelegramClient.prototype, 'invokeWithSender').mockImplementation(async (request) => {
      const { location, offset, limit } = request as Api.upload.GetFile
      const ref = (location as Api.InputDocumentFileLocation).fileReference.toString()
      if (ref === 'old') {
        throw Object.assign(new Error(), { errorMessage: 'FILE_REFERENCE_EXPIRED' })
      }
      const start = Number(offset.toString())
      return { bytes: content.subarray(start, start + limit) } as never
    })

    const media = await (await gateway()).openMedia(peer, 7)
    expect(media.sizeBytes).toBe(content.length)
    expect(media.mimeType).toBe('video/mp4')
    expect((await media.fetchBlock(0)).equals(content.subarray(0, MB))).toBe(true)
    expect((await media.fetchBlock(1)).equals(content.subarray(MB, 2 * MB))).toBe(true)
    expect((await media.fetchBlock(2)).equals(content.subarray(2 * MB))).toBe(true)
    await expect(media.fetchBlock(3)).rejects.toThrow(RangeError)
    expect(fetches).toBe(2)
  })
})
