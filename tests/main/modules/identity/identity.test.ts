import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { Identity, type Account, type Secrets } from '../../../../src/main/modules/identity'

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

const account = (over: Partial<Account> = {}): Account & { reset: Mock<() => void> } => ({
  isAuthorized: vi.fn(async () => true),
  sendCode: vi.fn(async () => {}),
  signIn: vi.fn(async () => 'ok' as const),
  checkPassword: vi.fn(async () => {}),
  logOut: vi.fn(async () => {}),
  ...over,
  reset: vi.fn<() => void>()
})

afterEach(() => vi.useRealTimers())

describe('status', () => {
  it('asks for credentials, then login, without connecting', async () => {
    const acc = account()
    expect(await new Identity(memory(null), acc).status()).toBe('needs-credentials')
    const noSession = memory({ ...saved, session: '' })
    expect(await new Identity(noSession, acc).status()).toBe('needs-login')
    expect(acc.isAuthorized).not.toHaveBeenCalled()
  })

  it('stays ready and keeps the secrets when offline', async () => {
    const store = memory(saved)
    const isAuthorized = vi.fn(async (): Promise<boolean> => {
      throw new Error('TELEGRAM_CONNECT_FAILED')
    })
    expect(await new Identity(store, account({ isAuthorized })).status()).toBe('ready')
    expect(store.load()).toEqual(saved)
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('stays ready when the authorization check fails for another reason', async () => {
    const store = memory(saved)
    const isAuthorized = async (): Promise<boolean> => {
      throw new Error('TIMEOUT')
    }
    expect(await new Identity(store, account({ isAuthorized })).status()).toBe('ready')
    expect(store.load()).toEqual(saved)
  })

  it('does not wait forever for a connection', async () => {
    vi.useFakeTimers()
    const identity = new Identity(
      memory(saved),
      account({ isAuthorized: () => new Promise(() => {}) })
    )
    const status = identity.status()
    await vi.advanceTimersByTimeAsync(8000)
    expect(await status).toBe('ready')
  })

  it('drops only the session when Telegram says it is logged out', async () => {
    const store = memory(saved)
    const acc = account({ isAuthorized: async () => false })
    expect(await new Identity(store, acc).status()).toBe('needs-login')
    expect(store.load()).toEqual({ ...saved, session: '' })
    expect(acc.reset).toHaveBeenCalled()
  })

  it('removes a revoked session even if it cannot be rewritten', async () => {
    const store = memory(saved, false)
    const identity = new Identity(store, account({ isAuthorized: async () => false }))
    expect(await identity.status()).toBe('needs-login')
    expect(store.load()).toBeNull()
  })
})

describe('credentials and login', () => {
  it('reports a missing keyring when saving credentials', () => {
    const store = memory(null, false)
    const identity = new Identity(store, account())
    expect(() => identity.setCredentials(1, 'fake')).toThrow('NO_SECRET_STORE')
    expect(store.load()).toBeNull()
  })

  it('rejects malformed credentials', () => {
    const identity = new Identity(memory(null), account())
    expect(() => identity.setCredentials(Number.NaN, 'fake')).toThrow('INVALID_CREDENTIALS')
    expect(() => identity.setCredentials(1, '  ')).toThrow('INVALID_CREDENTIALS')
  })

  it('setCredentials saves them without a session and resets the account', () => {
    const store = memory(saved)
    const acc = account()
    new Identity(store, acc).setCredentials(2, ' hash ')
    expect(store.load()).toEqual({ apiId: 2, apiHash: 'hash', session: '' })
    expect(acc.reset).toHaveBeenCalledOnce()
  })

  it('passes the login steps to the account', async () => {
    const acc = account({ signIn: vi.fn(async () => 'needs-password' as const) })
    const identity = new Identity(memory(saved), acc)
    await identity.sendCode('+5511999999999')
    expect(acc.sendCode).toHaveBeenCalledWith('+5511999999999')
    expect(await identity.signIn('123')).toBe('needs-password')
    await identity.checkPassword('senha')
    expect(acc.checkPassword).toHaveBeenCalledWith('senha')
  })
})

describe('signOut', () => {
  it('revokes the session, keeps the API credentials and resets the account', async () => {
    const store = memory(saved)
    const acc = account()
    await new Identity(store, acc).signOut()
    expect(acc.logOut).toHaveBeenCalledOnce()
    expect(store.load()).toEqual({ ...saved, session: '' })
    expect(acc.reset).toHaveBeenCalledOnce()
  })

  it('still clears the local session when Telegram cannot be reached', async () => {
    const store = memory(saved)
    const acc = account({ logOut: vi.fn(async () => Promise.reject(new Error('OFFLINE'))) })
    await new Identity(store, acc).signOut()
    expect(store.load()?.session).toBe('')
    expect(acc.reset).toHaveBeenCalledOnce()
  })

  it('does not wait forever for a Telegram that never answers', async () => {
    vi.useFakeTimers()
    const store = memory(saved)
    const acc = account({ logOut: vi.fn(() => new Promise<void>(() => {})) })
    const done = new Identity(store, acc).signOut()
    await vi.advanceTimersByTimeAsync(5000)
    await done
    expect(store.load()?.session).toBe('')
  })

  it('clears everything when the keyring refuses the save', async () => {
    const store = memory(saved, false)
    await new Identity(store, account()).signOut()
    expect(store.clear).toHaveBeenCalledOnce()
  })
})
