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

describe('isAuthorized', () => {
  const stub = (error?: object): void => {
    vi.spyOn(TelegramClient.prototype, 'invoke').mockImplementation(async (request) => {
      expect(request).toBeInstanceOf(Api.updates.GetState)
      if (error) throw Object.assign(new Error(), error)
      return {} as never
    })
  }

  it('is true when GetState answers', async () => {
    stub()
    await expect((await gateway()).isAuthorized()).resolves.toBe(true)
  })

  it.each([
    { code: 401, errorMessage: 'SOMETHING_ELSE' },
    { errorMessage: 'AUTH_KEY_UNREGISTERED' },
    { errorMessage: 'SESSION_REVOKED' },
    { errorMessage: 'USER_DEACTIVATED' },
    { errorMessage: 'SESSION_EXPIRED' },
    { code: 406, errorMessage: 'AUTH_KEY_DUPLICATED' }
  ])('is false for $errorMessage', async (error) => {
    stub(error)
    await expect((await gateway()).isAuthorized()).resolves.toBe(false)
  })

  it.each([{ code: 500, errorMessage: 'INTERNAL' }, { message: 'Not connected' }])(
    'rethrows other failures (%o)',
    async (error) => {
      stub(error)
      await expect((await gateway()).isAuthorized()).rejects.toMatchObject(error)
    }
  )

  it('fails to create the gateway when offline', async () => {
    vi.spyOn(TelegramClient.prototype, 'connect').mockResolvedValue(false)
    vi.spyOn(TelegramClient.prototype, 'destroy').mockResolvedValue()
    await expect(gateway()).rejects.toThrow('TELEGRAM_CONNECT_FAILED')
  })
})

describe('connection', () => {
  type Internals = { _connectionRetries: number; _sender?: { _retries: number } }

  it('keeps reconnecting without limit once connected', async () => {
    let client: Internals | undefined
    vi.spyOn(TelegramClient.prototype, 'connect').mockImplementation(async function (
      this: TelegramClient
    ) {
      client = this as unknown as Internals
      return true
    })
    await gateway()
    expect(client?._connectionRetries).toBe(Infinity)
  })

  it('gives up on the first connection after a while and destroys the client', async () => {
    vi.useFakeTimers()
    let client: Internals | undefined
    vi.spyOn(TelegramClient.prototype, 'connect').mockImplementation(function (
      this: TelegramClient
    ) {
      client = this as unknown as Internals
      client._sender = { _retries: Infinity }
      return new Promise(() => {})
    })
    const destroy = vi.spyOn(TelegramClient.prototype, 'destroy').mockResolvedValue()
    const created = expect(gateway()).rejects.toThrow('TELEGRAM_CONNECT_FAILED')
    await vi.advanceTimersByTimeAsync(30_000)
    await created
    expect(destroy).toHaveBeenCalled()
    // o laço de tentativas do GramJS para na próxima volta
    expect(client?._sender?._retries).toBe(0)
  })

  it('stops reconnecting when closed', async () => {
    let client: Internals | undefined
    vi.spyOn(TelegramClient.prototype, 'connect').mockImplementation(async function (
      this: TelegramClient
    ) {
      client = this as unknown as Internals
      client._sender = { _retries: Infinity }
      return true
    })
    const destroy = vi.spyOn(TelegramClient.prototype, 'destroy').mockResolvedValue()
    await (await gateway()).close?.()
    expect(destroy).toHaveBeenCalled()
    expect(client?._sender?._retries).toBe(0)
  })
})

describe('onFloodWait', () => {
  const flood = (): Error => Object.assign(new Error(), { errorMessage: 'FLOOD', seconds: 90 })

  async function setup(): Promise<{ g: TelegramGateway; onFloodWait: ReturnType<typeof vi.fn> }> {
    vi.useFakeTimers()
    const onFloodWait = vi.fn()
    const g = await createGramjsGateway(
      { apiId: 1, apiHash: 'fake', session: '' },
      () => undefined,
      { onFloodWait }
    )
    return { g, onFloodWait }
  }

  async function afterWait<T>(promise: Promise<T>): Promise<T> {
    await vi.advanceTimersByTimeAsync(90_000)
    return promise
  }

  it('is called by listChats', async () => {
    vi.spyOn(TelegramClient.prototype, 'getDialogs')
      .mockRejectedValueOnce(flood())
      .mockResolvedValue([] as never)
    const { g, onFloodWait } = await setup()
    await expect(afterWait(g.listChats())).resolves.toEqual([])
    expect(onFloodWait.mock.calls).toEqual([[90]])
  })

  it('is called by iterHistory', async () => {
    let opens = 0
    vi.spyOn(TelegramClient.prototype, 'iterMessages').mockImplementation(
      () =>
        (async function* () {
          if (opens++ === 0) throw flood()
          yield videoMessage(1)
        })() as never
    )
    const { g, onFloodWait } = await setup()
    const read = async (): Promise<number> => {
      let count = 0
      for await (const message of g.iterHistory(peer, () => undefined)) count += message.id
      return count
    }
    await expect(afterWait(read())).resolves.toBe(1)
    expect(onFloodWait.mock.calls).toEqual([[90]])
  })

  it('goes to the caller of iterHistory instead, when it gives one', async () => {
    let opens = 0
    vi.spyOn(TelegramClient.prototype, 'iterMessages').mockImplementation(
      () =>
        (async function* () {
          if (opens++ === 0) throw flood()
          yield videoMessage(1)
        })() as never
    )
    const { g, onFloodWait } = await setup()
    const own = vi.fn()
    const read = async (): Promise<void> => {
      const history = g.iterHistory(peer, () => undefined, own)
      for await (const message of history) expect(message.id).toBe(1)
    }
    await afterWait(read())
    expect(own.mock.calls).toEqual([[90]])
    expect(onFloodWait).not.toHaveBeenCalled()
  })

  it('is called by openMedia and fetchBlock', async () => {
    vi.spyOn(TelegramClient.prototype, 'getMessages')
      .mockRejectedValueOnce(flood())
      .mockResolvedValue([videoMessage(7)] as never)
    vi.spyOn(TelegramClient.prototype, 'getSender').mockResolvedValue({ dcId: 4 } as never)
    vi.spyOn(TelegramClient.prototype, 'invokeWithSender')
      .mockRejectedValueOnce(flood())
      .mockResolvedValue({ bytes: content.subarray(2 * MB) } as never)
    const { g, onFloodWait } = await setup()
    const media = await afterWait(g.openMedia(peer, 7))
    expect(onFloodWait.mock.calls).toEqual([[90]])
    await expect(afterWait(media.fetchBlock(2))).resolves.toHaveLength(10)
    expect(onFloodWait.mock.calls).toEqual([[90], [90]])
  })
})
