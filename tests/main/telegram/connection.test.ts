import { afterEach, describe, expect, it, vi } from 'vitest'
import { TelegramConnection, type Secrets } from '../../../src/main/telegram/connection'
import type { TelegramGateway } from '../../../src/main/telegram/gateway'

const saved: Secrets = { apiId: 1, apiHash: 'fake', session: 'fake-session' }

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
