import type { AuthStatus } from '../../../shared/api'
import type { Account, SecretStore } from './types'

const STATUS_TIMEOUT_MS = 8000

/** Dono das credenciais e da sessão: diz em que passo do login o usuário está. */
export class Identity {
  constructor(
    private readonly store: SecretStore,
    private readonly account: Account
  ) {}

  // Sem rede não é logout: só um "não autorizado" explícito do Telegram derruba a sessão.
  async status(): Promise<AuthStatus> {
    const saved = this.store.load()
    if (!saved) return 'needs-credentials'
    if (!saved.session) return 'needs-login'

    let timer: NodeJS.Timeout | undefined
    const authorized = await Promise.race([
      this.account.isAuthorized().catch(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(resolve, STATUS_TIMEOUT_MS, true)
      })
    ])
    clearTimeout(timer)
    if (authorized) return 'ready'

    try {
      this.store.save({ ...saved, session: '' })
    } catch {
      this.store.clear()
    }
    this.account.reset()
    return 'needs-login'
  }

  /** Lança `NO_SECRET_STORE` sem cofre do sistema. */
  setCredentials(apiId: number, apiHash: string): void {
    const hash = typeof apiHash === 'string' ? apiHash.trim() : ''
    if (!Number.isInteger(apiId) || apiId <= 0 || !hash) throw new Error('INVALID_CREDENTIALS')
    this.store.save({ apiId, apiHash: hash, session: '' })
    this.account.reset()
  }

  sendCode(phone: string): Promise<void> {
    return this.account.sendCode(phone)
  }

  signIn(code: string): Promise<'ok' | 'needs-password'> {
    return this.account.signIn(code)
  }

  checkPassword(password: string): Promise<void> {
    return this.account.checkPassword(password)
  }
}
