import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Api, TelegramClient, helpers } from 'telegram'
import { AuthKey } from 'telegram/crypto/AuthKey'
import { PromisedNetSockets } from 'telegram/extensions'
import { MemorySession } from 'telegram/sessions'
import { createGramjsGateway } from '../../../../src/main/modules/telegram/gramjs-gateway'
import type { MediaHandle, TelegramGateway } from '../../../../src/main/modules/telegram/gateway'
import type { TelegramMessage } from '../../../../src/main/modules/telegram'
import type { PeerRef } from '../../../../src/main/modules/telegram'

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
    const out: TelegramMessage[] = []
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
  it('reports a video mime without the video attribute as a document', async () => {
    const document = new Api.Document({
      id: big(1),
      accessHash: big(2),
      fileReference: Buffer.from('ref'),
      date: 0,
      mimeType: 'video/mp4',
      size: big(10),
      dcId: 4,
      attributes: [new Api.DocumentAttributeFilename({ fileName: 'aula.mp4' })]
    })
    vi.spyOn(TelegramClient.prototype, 'iterMessages').mockImplementation(
      () =>
        (async function* () {
          yield new Api.Message({
            id: 1,
            peerId: new Api.PeerChannel({ channelId: big(123) }),
            date: 101,
            message: '',
            media: new Api.MessageMediaDocument({ document })
          })
        })() as never
    )
    const out: TelegramMessage[] = []
    for await (const m of (await gateway()).iterHistory(peer, () => {})) out.push(m)
    // decidir que é aula é do course-structure, não da ACL
    expect(out[0].media).toEqual({
      kind: 'document',
      fileName: 'aula.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 10,
      durationSec: null
    })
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

describe('chatPhoto', () => {
  const stub = (download: () => Promise<Buffer | string | undefined>): void => {
    vi.spyOn(TelegramClient.prototype, 'getEntity').mockResolvedValue({} as never)
    vi.spyOn(TelegramClient.prototype, 'downloadProfilePhoto').mockImplementation(download as never)
  }

  it('returns the photo bytes', async () => {
    stub(async () => Buffer.from([1, 2, 3]))
    await expect((await gateway()).chatPhoto(peer)).resolves.toEqual(Buffer.from([1, 2, 3]))
  })

  it('is null when the chat has no photo', async () => {
    stub(async () => Buffer.alloc(0))
    await expect((await gateway()).chatPhoto(peer)).resolves.toBeNull()
  })

  it('rejects when Telegram fails, so callers can tell it from "no photo"', async () => {
    stub(async () => {
      throw new Error('PEER_ID_INVALID')
    })
    await expect((await gateway()).chatPhoto(peer)).rejects.toThrow('PEER_ID_INVALID')
  })

  it('waits out a FLOOD_WAIT on the entity lookup', async () => {
    vi.useFakeTimers()
    const getEntity = vi
      .spyOn(TelegramClient.prototype, 'getEntity')
      .mockRejectedValueOnce(
        Object.assign(new Error('FLOOD'), { seconds: 2, errorMessage: 'FLOOD' })
      )
      .mockResolvedValue({} as never)
    vi.spyOn(TelegramClient.prototype, 'downloadProfilePhoto').mockResolvedValue(
      Buffer.from([1]) as never
    )
    const promise = (await gateway()).chatPhoto(peer)
    await vi.advanceTimersByTimeAsync(5000)
    await expect(promise).resolves.toEqual(Buffer.from([1]))
    expect(getEntity).toHaveBeenCalledTimes(2)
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

// Daqui para baixo o TelegramClient, os MTProtoSender e as conexões são os do GramJS de
// verdade; só o socket TCP (sem rede) e a busca do endereço do DC são falsos.
describe('real GramJS senders', () => {
  type FakeSocket = {
    closed: boolean
    stream: Buffer
    canRead?: Promise<boolean>
    resolveRead?: (value: boolean) => void
  }
  type Sender = {
    disconnect(): Promise<void>
    isConnected(): boolean
    _connection?: { socket: FakeSocket }
  }
  type Client = {
    _sender?: unknown
    _exportedSenderPromises: Map<number, Promise<Sender>>
    _exportedSenderReleaseTimeouts: Map<number, NodeJS.Timeout>
  }

  let client: Client | undefined
  const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

  async function until(done: () => boolean): Promise<void> {
    for (let i = 0; i < 200 && !done(); i++) await sleep(10)
    expect(done()).toBe(true)
  }

  // O socket "conecta" sem rede e só recebe o que o teste empurra.
  function offlineTcp(): ReturnType<typeof vi.spyOn> {
    return vi.spyOn(PromisedNetSockets.prototype, 'connect').mockImplementation(async function (
      this: PromisedNetSockets
    ) {
      const socket = this as unknown as FakeSocket
      socket.closed = false
      socket.stream = Buffer.alloc(0)
      socket.canRead = new Promise((resolve) => (socket.resolveRead = resolve))
      return this
    })
  }

  function receive(socket: FakeSocket, bytes: Buffer): void {
    socket.stream = Buffer.concat([socket.stream, bytes])
    socket.resolveRead?.(true)
  }

  async function setup(): Promise<{ g: TelegramGateway; media: MediaHandle }> {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(TelegramClient.prototype, 'connect').mockImplementation(async function (
      this: TelegramClient
    ) {
      client = this as unknown as Client
      return true
    })
    // porta 1 em localhost: se algo escapasse do falso, seria recusado na hora
    vi.spyOn(TelegramClient.prototype, 'getDC').mockResolvedValue({
      id: 4,
      ipAddress: '127.0.0.1',
      port: 1
    })
    vi.spyOn(TelegramClient.prototype, 'getMessages').mockResolvedValue([videoMessage(7)] as never)
    const key = new AuthKey()
    await key.setKey(Buffer.alloc(256, 7))
    vi.spyOn(MemorySession.prototype, 'getAuthKey').mockReturnValue(key)
    const g = await gateway()
    return { g, media: await g.openMedia(peer, 7) }
  }

  afterEach(() => {
    client = undefined
  })

  it('reports the bytes of the download connection to the media handle, not to the main one', async () => {
    offlineTcp()
    const { g, media } = await setup()
    void media.fetchBlock(0).catch(() => {})
    await until(() => client?._exportedSenderPromises.has(4) ?? false)
    const sender = await client!._exportedSenderPromises.get(4)!
    expect(media.lastReceivedAt?.()).toBe(0)

    const before = Date.now()
    receive(sender._connection!.socket, Buffer.from([1, 2, 3]))
    await until(() => (media.lastReceivedAt?.() ?? 0) >= before)
    expect(g.lastReceivedAt?.()).toBe(0)
    await g.close?.()
  })

  it('reports the bytes of the main connection to the gateway', async () => {
    const { g } = await setup()
    const Socket = (client as unknown as TelegramClient).networkSocket
    const socket = new Socket() as unknown as FakeSocket
    socket.closed = false
    socket.stream = Buffer.alloc(0)
    socket.canRead = new Promise((resolve) => (socket.resolveRead = resolve))
    client!._sender = { _connection: { socket } }
    expect(g.lastReceivedAt?.()).toBe(0)

    const before = Date.now()
    const read = (socket as unknown as PromisedNetSockets).read(3)
    receive(socket, Buffer.from([1, 2, 3]))
    await read
    expect(g.lastReceivedAt?.()).toBeGreaterThanOrEqual(before)
    client!._sender = undefined
    await g.close?.()
  })

  it('ends the connect loop of an exported sender still pending at shutdown', async () => {
    const attempts = vi
      .spyOn(PromisedNetSockets.prototype, 'connect')
      .mockRejectedValue(new Error('connect ECONNREFUSED'))
    const { g, media } = await setup()
    void media.fetchBlock(0).catch(() => {})
    // o GramJS tenta de novo a cada segundo, sem limite
    await until(() => attempts.mock.calls.length >= 1)
    await g.close?.()
    const after = attempts.mock.calls.length
    await sleep(2_500)
    expect(attempts.mock.calls.length).toBe(after)
    expect(client!._exportedSenderPromises.size).toBe(0)
  })

  it('disconnects exported senders on shutdown and does not borrow them again', async () => {
    offlineTcp()
    const { g, media } = await setup()
    void media.fetchBlock(0).catch(() => {})
    await until(() => client?._exportedSenderPromises.has(4) ?? false)
    const sender = await client!._exportedSenderPromises.get(4)!
    await until(() => sender.isConnected())
    const disconnect = vi.spyOn(sender, 'disconnect')
    expect(client!._exportedSenderReleaseTimeouts.size).toBe(1)

    await g.close?.()
    await until(() => disconnect.mock.calls.length > 0)
    expect(sender.isConnected()).toBe(false)
    expect(client!._exportedSenderReleaseTimeouts.size).toBe(0)
    // um pedido depois do fim não reconecta nada: falha
    await expect((client as unknown as TelegramClient).getSender(4)).rejects.toThrow(
      'CLIENT_CLOSED'
    )
  })
})
