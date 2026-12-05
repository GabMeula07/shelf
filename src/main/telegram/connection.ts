// Sem importar o Electron: o cofre e a conexão chegam de fora.
import type { AuthStatus } from '../../shared/api'
import type { TelegramGateway } from './gateway'

export type Secrets = { apiId: number; apiHash: string; session: string }

type SecretStore = {
  load(): Secrets | null
  save(value: Secrets): void
  clear(): void
}

type Connect = (creds: Secrets, onSession: (session: string) => void) => Promise<TelegramGateway>

const STATUS_TIMEOUT_MS = 8000
const LOGOUT_TIMEOUT_MS = 5000

/** Dono do gateway: conecta só quando alguém precisa e tenta de novo depois de uma falha. */
export class TelegramConnection {
  private current: Promise<TelegramGateway> | null = null

  /** Pode ser usado a qualquer momento: cada chamada conecta se for preciso. */
  readonly gateway: TelegramGateway = {
    isAuthorized: async () => (await this.connected()).isAuthorized(),
    sendCode: async (phone) => (await this.connected()).sendCode(phone),
    signIn: (code) => this.persisting((gw) => gw.signIn(code)),
    checkPassword: (password) => this.persisting((gw) => gw.checkPassword(password)),
    listChats: async () => (await this.connected()).listChats(),
    iterHistory: (peer, onProgress) => this.history(peer, onProgress),
    openMedia: async (peer, messageId) => (await this.connected()).openMedia(peer, messageId)
  }

  constructor(
    private readonly secrets: SecretStore,
    private readonly connect: Connect
  ) {}

  // Sem rede não é logout: só um "não autorizado" explícito do Telegram derruba a sessão.
  async status(): Promise<AuthStatus> {
    const saved = this.secrets.load()
    if (!saved) return 'needs-credentials'
    if (!saved.session) return 'needs-login'

    let timer: NodeJS.Timeout | undefined
    const authorized = await Promise.race([
      this.gateway.isAuthorized().catch(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(resolve, STATUS_TIMEOUT_MS, true)
      })
    ])
    clearTimeout(timer)
    if (authorized) return 'ready'

    try {
      this.secrets.save({ ...saved, session: '' })
    } catch {
      this.secrets.clear()
    }
    this.close()
    return 'needs-login'
  }

  /** Lança `NO_SECRET_STORE` sem cofre do sistema. */
  setCredentials(apiId: number, apiHash: string): void {
    const hash = typeof apiHash === 'string' ? apiHash.trim() : ''
    if (!Number.isInteger(apiId) || apiId <= 0 || !hash) throw new Error('INVALID_CREDENTIALS')
    this.secrets.save({ apiId, apiHash: hash, session: '' })
    this.close()
  }

  close(): void {
    const old = this.current
    this.current = null
    old?.then((gw) => gw.close?.()).catch(() => {})
  }

  private connected(): Promise<TelegramGateway> {
    if (this.current) return this.current
    const creds = this.secrets.load()
    if (!creds) return Promise.reject(new Error('NOT_CONFIGURED'))
    const attempt = this.connect(creds, (session) => this.secrets.save({ ...creds, session }))
    this.current = attempt
    attempt.catch(() => {
      if (this.current === attempt) this.current = null
    })
    return attempt
  }

  // Sem cofre, o cliente fica autorizado só em memória e não serve para outra tentativa:
  // revoga essa autorização (se der) e descarta o cliente.
  private async persisting<T>(login: (gw: TelegramGateway) => Promise<T>): Promise<T> {
    const gw = await this.connected()
    try {
      return await login(gw)
    } catch (error) {
      if ((error as Error).message === 'NO_SECRET_STORE') {
        let timer: NodeJS.Timeout | undefined
        await Promise.race([
          gw.logOut?.().catch(() => {}),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, LOGOUT_TIMEOUT_MS)
          })
        ])
        clearTimeout(timer)
        this.close()
      }
      throw error
    }
  }

  private async *history(
    ...args: Parameters<TelegramGateway['iterHistory']>
  ): ReturnType<TelegramGateway['iterHistory']> {
    yield* (await this.connected()).iterHistory(...args)
  }
}
