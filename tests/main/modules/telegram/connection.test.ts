import { afterEach, describe, expect, it, vi } from 'vitest'
import { TelegramConnection, type Secrets } from '../../../../src/main/modules/telegram/connection'
import type { MediaHandle, TelegramGateway } from '../../../../src/main/modules/telegram/gateway'
import type { TelegramMessage } from '../../../../src/main/modules/telegram'
import type { PeerRef } from '../../../../src/shared/types'

const saved: Secrets = { apiId: 1, apiHash: 'fake', session: 'fake-session' }
const peer: PeerRef = { kind: 'channel', id: '1', accessHash: '2' }

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function memory(initial: Secrets | null, keyring = true) {
  let value = initial
  return {
    load: () => value,
    save: vi.fn((next: Secrets) => {
      if (!keyring) throw new Error('NO_SECRET_STORE')
      value = next
    }),
    clear: vi.fn(() => {
      value = null
    })
  }
}

const gateway = (over: Partial<TelegramGateway> = {}): TelegramGateway => ({
  isAuthorized: async () => true,
  sendCode: async () => {},
  signIn: async () => 'ok',
  checkPassword: async () => {},
  listChats: async () => [],
  iterHistory: async function* () {
    yield* []
  },
  openMedia: async () => {
    throw new Error('NO_MEDIA')
  },
  close: vi.fn(async () => {}),
  ...over
})

afterEach(() => vi.useRealTimers())

describe('status', () => {
  it('asks for credentials, then login, without connecting', async () => {
    const connect = vi.fn()
    expect(await new TelegramConnection(memory(null), connect).status()).toBe('needs-credentials')
    const noSession = memory({ ...saved, session: '' })
    expect(await new TelegramConnection(noSession, connect).status()).toBe('needs-login')
    expect(connect).not.toHaveBeenCalled()
  })

  it('stays ready and keeps the secrets when offline, then reconnects on demand', async () => {
    const store = memory(saved)
    const connect = vi
      .fn()
      .mockRejectedValueOnce(new Error('TELEGRAM_CONNECT_FAILED'))
      .mockResolvedValue(gateway())
    const connection = new TelegramConnection(store, connect)
    expect(await connection.status()).toBe('ready')
    expect(store.load()).toEqual(saved)
    expect(store.clear).not.toHaveBeenCalled()
    expect(await connection.gateway.listChats()).toEqual([])
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('stays ready when the authorization check fails for another reason', async () => {
    const store = memory(saved)
    const isAuthorized = async (): Promise<boolean> => {
      throw new Error('TIMEOUT')
    }
    const connection = new TelegramConnection(store, async () => gateway({ isAuthorized }))
    expect(await connection.status()).toBe('ready')
    expect(store.load()).toEqual(saved)
  })

  it('does not wait forever for a connection', async () => {
    vi.useFakeTimers()
    const connection = new TelegramConnection(memory(saved), () => new Promise(() => {}))
    const status = connection.status()
    await vi.advanceTimersByTimeAsync(8000)
    expect(await status).toBe('ready')
  })

  it('drops only the session when Telegram says it is logged out', async () => {
    const store = memory(saved)
    const old = gateway({ isAuthorized: async () => false })
    const connection = new TelegramConnection(store, async () => old)
    expect(await connection.status()).toBe('needs-login')
    expect(store.load()).toEqual({ ...saved, session: '' })
    await vi.waitFor(() => expect(old.close).toHaveBeenCalled())
  })

  it('removes a revoked session even if it cannot be rewritten', async () => {
    const store = memory(saved, false)
    const connection = new TelegramConnection(store, async () =>
      gateway({ isAuthorized: async () => false })
    )
    expect(await connection.status()).toBe('needs-login')
    expect(store.load()).toBeNull()
  })
})

describe('credentials and login', () => {
  it('reports a missing keyring when saving credentials', () => {
    const store = memory(null, false)
    const connection = new TelegramConnection(store, vi.fn())
    expect(() => connection.setCredentials(1, 'fake')).toThrow('NO_SECRET_STORE')
    expect(store.load()).toBeNull()
  })

  it('rejects malformed credentials', () => {
    const connection = new TelegramConnection(memory(null), vi.fn())
    expect(() => connection.setCredentials(Number.NaN, 'fake')).toThrow('INVALID_CREDENTIALS')
    expect(() => connection.setCredentials(1, '  ')).toThrow('INVALID_CREDENTIALS')
  })

  it('saves the session the gateway hands over and reuses that gateway', async () => {
    const store = memory(null)
    const connect = vi.fn(async (_: Secrets, onSession: (s: string) => void) =>
      gateway({
        signIn: async () => {
          onSession('new-session')
          return 'ok'
        }
      })
    )
    const connection = new TelegramConnection(store, connect)
    connection.setCredentials(1, 'fake')
    await connection.gateway.sendCode('0')
    expect(await connection.gateway.signIn('0')).toBe('ok')
    expect(store.load()).toEqual({ apiId: 1, apiHash: 'fake', session: 'new-session' })
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('fails with NOT_CONFIGURED without credentials', async () => {
    const connection = new TelegramConnection(memory(null), vi.fn())
    await expect(connection.gateway.listChats()).rejects.toThrow('NOT_CONFIGURED')
  })
})

describe('session that cannot be saved', () => {
  // Como no gramjs-gateway: o Telegram autoriza e só então `onSession` falha.
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  function setup(logOut: () => Promise<void>) {
    const made: TelegramGateway[] = []
    const connect = vi.fn(async (_: Secrets, onSession: (s: string) => void) => {
      const gw = gateway({
        signIn: async () => {
          onSession('new-session')
          return 'ok'
        },
        checkPassword: async () => onSession('new-session'),
        logOut: vi.fn(logOut)
      })
      made.push(gw)
      return gw
    })
    const store = memory({ ...saved, session: '' }, false)
    return { made, connect, connection: new TelegramConnection(store, connect) }
  }

  const attempts = {
    signIn: (c: TelegramConnection) => c.gateway.signIn('0'),
    checkPassword: (c: TelegramConnection) => c.gateway.checkPassword('fake')
  }

  for (const [name, attempt] of Object.entries(attempts)) {
    it(`${name}: logs out, closes and uses a fresh client next time`, async () => {
      const { made, connect, connection } = setup(async () => {})
      await expect(attempt(connection)).rejects.toThrow('NO_SECRET_STORE')
      expect(made[0].logOut).toHaveBeenCalledTimes(1)
      await vi.waitFor(() => expect(made[0].close).toHaveBeenCalled())
      await connection.gateway.sendCode('0')
      expect(connect).toHaveBeenCalledTimes(2)
    })
  }

  it('still closes and reports the keyring when logging out fails or hangs', async () => {
    vi.useFakeTimers()
    for (const logOut of [
      () => Promise.reject(new Error('TIMEOUT')),
      () => new Promise<void>(() => {})
    ]) {
      const { made, connection } = setup(logOut)
      const result = expect(connection.gateway.signIn('0')).rejects.toThrow('NO_SECRET_STORE')
      await vi.advanceTimersByTimeAsync(5000)
      await result
      expect(made[0].close).toHaveBeenCalled()
    }
  })

  it('keeps the client on other login errors', async () => {
    const logOut = vi.fn(async () => {})
    const old = gateway({
      logOut,
      signIn: async () => {
        throw new Error('PHONE_CODE_INVALID')
      }
    })
    const connection = new TelegramConnection(memory(saved), async () => old)
    await expect(connection.gateway.signIn('0')).rejects.toThrow('PHONE_CODE_INVALID')
    expect(logOut).not.toHaveBeenCalled()
    expect(old.close).not.toHaveBeenCalled()
  })
})

describe('watchdog', () => {
  const never = <T>(): Promise<T> => new Promise<T>(() => {})
  const block = Buffer.from('bloco')

  it('rejects a call that never settles and connects again on the next one', async () => {
    vi.useFakeTimers()
    const dead = gateway({ listChats: never })
    const connect = vi.fn().mockResolvedValueOnce(dead).mockResolvedValue(gateway())
    const connection = new TelegramConnection(memory(saved), connect)
    const call = expect(connection.gateway.listChats()).rejects.toThrow('TIMEOUT')
    await vi.advanceTimersByTimeAsync(90_000)
    await call
    expect(dead.close).toHaveBeenCalled()
    await expect(connection.gateway.listChats()).resolves.toEqual([])
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('waits longer than the flood waits GramJS sleeps through by itself', async () => {
    vi.useFakeTimers()
    const slow = (): Promise<[]> => new Promise((resolve) => setTimeout(resolve, 70_000, []))
    const connection = new TelegramConnection(memory(saved), async () =>
      gateway({ listChats: slow })
    )
    const call = connection.gateway.listChats()
    await vi.advanceTimersByTimeAsync(70_000)
    await expect(call).resolves.toEqual([])
  })

  it('is suspended while a reported flood wait runs, and fails the other calls on that connection', async () => {
    vi.useFakeTimers()
    let reported: ((sec: number) => void) | undefined
    const waiting = (): Promise<[]> => {
      reported?.(300)
      return new Promise((resolve) => setTimeout(resolve, 350_000, []))
    }
    const connect = vi.fn(async (_: Secrets, __: unknown, onFloodWait: (sec: number) => void) => {
      reported = onFloodWait
      return gateway({ listChats: waiting })
    })
    const connection = new TelegramConnection(memory(saved), connect)
    const call = connection.gateway.listChats()
    await vi.advanceTimersByTimeAsync(350_000)
    await expect(call).resolves.toEqual([])
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('fails every pending call of a dead connection at once', async () => {
    vi.useFakeTimers()
    const connection = new TelegramConnection(memory(saved), async () =>
      gateway({ listChats: never, isAuthorized: never })
    )
    const first = expect(connection.gateway.listChats()).rejects.toThrow('TIMEOUT')
    await vi.advanceTimersByTimeAsync(60_000)
    const second = expect(connection.gateway.isAuthorized()).rejects.toThrow('TIMEOUT')
    await vi.advanceTimersByTimeAsync(30_000)
    await first
    await second
  })

  it('bounds each history item, not the whole reading', async () => {
    vi.useFakeTimers()
    const message = (id: number): TelegramMessage => ({ id, date: id, text: '', media: null })
    const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60_000))
    const iterHistory = async function* (): AsyncIterable<TelegramMessage> {
      for (const id of [1, 2, 3]) {
        await tick()
        yield message(id)
      }
      await never()
    }
    const connection = new TelegramConnection(memory(saved), async () => gateway({ iterHistory }))
    const ids: number[] = []
    const read = (async () => {
      for await (const m of connection.gateway.iterHistory(peer, () => {})) ids.push(m.id)
    })()
    const failed = expect(read).rejects.toThrow('TIMEOUT')
    await vi.advanceTimersByTimeAsync(180_000)
    expect(ids).toEqual([1, 2, 3])
    await vi.advanceTimersByTimeAsync(90_000)
    await failed
  })

  it('passes the history flood waits to the caller and honors them', async () => {
    vi.useFakeTimers()
    const iterHistory = async function* (
      _: PeerRef,
      __: (n: number) => void,
      onFloodWait?: (sec: number) => void
    ): AsyncIterable<TelegramMessage> {
      onFloodWait?.(200)
      await new Promise((resolve) => setTimeout(resolve, 200_000))
      yield { id: 1, date: 1, text: '', media: null }
    }
    const connection = new TelegramConnection(memory(saved), async () => gateway({ iterHistory }))
    const waits: number[] = []
    const read = (async () => {
      const ids: number[] = []
      for await (const m of connection.gateway.iterHistory(
        peer,
        () => {},
        (s) => waits.push(s)
      )) {
        ids.push(m.id)
      }
      return ids
    })()
    await vi.advanceTimersByTimeAsync(200_000)
    await expect(read).resolves.toEqual([1])
    expect(waits).toEqual([200])
  })

  it('reopens a media handle on the new connection after a stuck block', async () => {
    vi.useFakeTimers()
    const media = (fetchBlock: () => Promise<Buffer>): (() => Promise<MediaHandle>) => {
      return async () => ({ sizeBytes: 10, mimeType: 'video/mp4', fetchBlock })
    }
    const stuck = gateway({ openMedia: media(never) })
    const fresh = gateway({ openMedia: media(async () => block) })
    const connect = vi.fn().mockResolvedValueOnce(stuck).mockResolvedValue(fresh)
    const connection = new TelegramConnection(memory(saved), connect)
    const handle = await connection.gateway.openMedia(peer, 7)
    const first = expect(handle.fetchBlock(0)).rejects.toThrow('TIMEOUT')
    await vi.advanceTimersByTimeAsync(90_000)
    await first
    await expect(handle.fetchBlock(0)).resolves.toBe(block)
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('keeps a slow call while its connection keeps receiving bytes', async () => {
    vi.useFakeTimers()
    const slow = (): Promise<[]> => new Promise((resolve) => setTimeout(resolve, 400_000, []))
    const connect = vi.fn(async () =>
      gateway({ listChats: slow, lastReceivedAt: () => Date.now() - 5_000 })
    )
    const connection = new TelegramConnection(memory(saved), connect)
    const call = connection.gateway.listChats()
    await vi.advanceTimersByTimeAsync(400_000)
    await expect(call).resolves.toEqual([])
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('drops the connection once its bytes stop, counting from the last one', async () => {
    vi.useFakeTimers()
    const start = Date.now()
    const dead = gateway({
      listChats: never,
      // os bytes chegam até 100 s e param
      lastReceivedAt: () => Math.min(Date.now(), start + 100_000)
    })
    const connection = new TelegramConnection(memory(saved), async () => dead)
    let failed = false
    connection.gateway.listChats().catch(() => (failed = true))
    await vi.advanceTimersByTimeAsync(189_000)
    expect(failed).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(failed).toBe(true)
    expect(dead.close).toHaveBeenCalled()
  })

  it('keeps slow blocks while the download connection receives bytes', async () => {
    vi.useFakeTimers()
    // 5 blocos de 1 MiB a ~100 kbps: cada um leva minutos, mas os bytes não param
    const slowBlock = (): Promise<Buffer> =>
      new Promise((resolve) => setTimeout(resolve, 420_000, block))
    const connect = vi.fn(async () =>
      gateway({
        lastReceivedAt: () => Date.now(),
        openMedia: async () => ({
          sizeBytes: 5 * 1024 * 1024,
          mimeType: 'video/mp4',
          fetchBlock: slowBlock,
          lastReceivedAt: () => Date.now() - 1_000
        })
      })
    )
    const connection = new TelegramConnection(memory(saved), connect)
    const handle = await connection.gateway.openMedia(peer, 7)
    const blocks = Promise.all([0, 1, 2, 3, 4].map((i) => handle.fetchBlock(i)))
    await vi.advanceTimersByTimeAsync(420_000)
    await expect(blocks).resolves.toHaveLength(5)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('drops a stuck block whose download connection is silent, even if the main one answers', async () => {
    vi.useFakeTimers()
    const stuck = gateway({
      lastReceivedAt: () => Date.now(),
      openMedia: async () => ({
        sizeBytes: 10,
        mimeType: 'video/mp4',
        fetchBlock: never,
        lastReceivedAt: () => 0
      })
    })
    const fresh = gateway({
      openMedia: async () => ({
        sizeBytes: 10,
        mimeType: 'video/mp4',
        fetchBlock: async () => block
      })
    })
    const connect = vi.fn().mockResolvedValueOnce(stuck).mockResolvedValue(fresh)
    const connection = new TelegramConnection(memory(saved), connect)
    const handle = await connection.gateway.openMedia(peer, 7)
    const first = expect(handle.fetchBlock(0)).rejects.toThrow('TIMEOUT')
    await vi.advanceTimersByTimeAsync(90_000)
    await first
    expect(stuck.close).toHaveBeenCalled()
    await expect(handle.fetchBlock(0)).resolves.toBe(block)
  })

  it('reopens a media handle when the connection was replaced meanwhile', async () => {
    const opened: number[] = []
    let n = 0
    const connect = vi.fn(async () => {
      const id = ++n
      return gateway({
        openMedia: async () => {
          opened.push(id)
          return { sizeBytes: 10, mimeType: 'video/mp4', fetchBlock: async () => block }
        }
      })
    })
    const connection = new TelegramConnection(memory(saved), connect)
    const handle = await connection.gateway.openMedia(peer, 7)
    connection.close()
    await expect(handle.fetchBlock(0)).resolves.toBe(block)
    expect(opened).toEqual([1, 2])
  })
})
