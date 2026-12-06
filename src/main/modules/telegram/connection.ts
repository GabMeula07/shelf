// Sem importar o Electron: o cofre e a conexão chegam de fora.
import type { AuthStatus } from '../../../shared/api'
import type { PeerRef } from '../../../shared/types'
import type { TelegramMessage } from './gateway'
import type { MediaHandle, TelegramGateway } from './gateway'

export type Secrets = { apiId: number; apiHash: string; session: string }

type SecretStore = {
  load(): Secrets | null
  save(value: Secrets): void
  clear(): void
}

/** `onFloodWait` deve receber toda espera de FLOOD_WAIT que o gateway cumprir. */
type Connect = (
  creds: Secrets,
  onSession: (session: string) => void,
  onFloodWait: (seconds: number) => void
) => Promise<TelegramGateway>

const STATUS_TIMEOUT_MS = 8000
const LOGOUT_TIMEOUT_MS = 5000
/**
 * Uma chamada pendente cuja conexão passa esse tempo sem receber nenhum byte é tida como
 * morta. O prazo conta do último byte, não do início da chamada: num link lento os bytes
 * continuam chegando e nada cai. Passa dos 60 s que o GramJS dorme sozinho num FLOOD_WAIT
 * curto; as esperas maiores, avisadas, suspendem o prazo.
 */
export const CALL_TIMEOUT_MS = 90_000

/** Quando chegou o último byte pela conexão que serve uma chamada (0 se não se sabe). */
type ReceivedAt = () => number

/** Uma conexão e o sinal que derruba de uma vez tudo o que ainda espera por ela. */
type Link = {
  gateway: Promise<TelegramGateway>
  gw?: TelegramGateway
  dead: Promise<never>
  kill(error: Error): void
}

/** Dono do gateway: conecta só quando alguém precisa e tenta de novo depois de uma falha. */
export class TelegramConnection {
  private current: Link | null = null
  // Até quando vai a espera de FLOOD_WAIT mais longa em curso.
  private waitingUntil = 0

  /** Pode ser usado a qualquer momento: cada chamada conecta se for preciso. */
  readonly gateway: TelegramGateway = {
    isAuthorized: () => this.call((gw) => gw.isAuthorized()),
    sendCode: (phone) => this.call((gw) => gw.sendCode(phone)),
    signIn: (code) => this.persisting((gw) => gw.signIn(code)),
    checkPassword: (password) => this.persisting((gw) => gw.checkPassword(password)),
    listChats: () => this.call((gw) => gw.listChats()),
    iterHistory: (...args) => this.history(...args),
    openMedia: (peer, messageId) => this.media(peer, messageId)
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
    if (old) this.drop(old)
  }

  private link(): Link {
    if (this.current) return this.current
    let kill: (error: Error) => void = () => {}
    const dead = new Promise<never>((_, reject) => {
      kill = reject
    })
    dead.catch(() => {})
    const creds = this.secrets.load()
    if (!creds) return { gateway: Promise.reject(new Error('NOT_CONFIGURED')), dead, kill }
    const gateway = this.connect(
      creds,
      (session) => this.secrets.save({ ...creds, session }),
      (seconds) => this.floodWait(seconds)
    )
    const link: Link = { gateway, dead, kill }
    this.current = link
    gateway.then(
      (gw) => {
        link.gw = gw
      },
      () => {
        if (this.current === link) this.current = null
      }
    )
    return link
  }

  // Encerra a conexão e solta quem ainda esperava por ela.
  private drop(link: Link): void {
    if (this.current === link) this.current = null
    link.kill(new Error('TIMEOUT'))
    link.gateway.then((gw) => gw.close?.()).catch(() => {})
  }

  private floodWait(seconds: number): void {
    this.waitingUntil = Math.max(this.waitingUntil, Date.now() + seconds * 1000)
  }

  // Bytes da conexão principal: a das chamadas que não são blocos.
  private mainReceivedAt(link: Link): ReceivedAt {
    return () => link.gw?.lastReceivedAt?.() ?? 0
  }

  /**
   * Se a conexão que serve a chamada passa CALL_TIMEOUT_MS sem receber nenhum byte (fora as
   * esperas avisadas), rejeita com `TIMEOUT` e descarta a conexão: a próxima chamada conecta
   * de novo. Enquanto chegam bytes, a chamada pode levar o tempo que for.
   */
  private guard<T>(link: Link, work: Promise<T>, receivedAt: ReceivedAt): Promise<T> {
    const started = Date.now()
    let timer: NodeJS.Timeout | undefined
    const check = (): void => {
      const since = Math.max(started, this.waitingUntil, receivedAt())
      const left = since + CALL_TIMEOUT_MS - Date.now()
      if (left > 0) timer = setTimeout(check, left)
      else this.drop(link)
    }
    timer = setTimeout(check, CALL_TIMEOUT_MS)
    return Promise.race([work, link.dead]).finally(() => clearTimeout(timer))
  }

  private call<T>(use: (gw: TelegramGateway) => Promise<T>): Promise<T> {
    const link = this.link()
    return this.guard(link, link.gateway.then(use), this.mainReceivedAt(link))
  }

  // Sem cofre, o cliente fica autorizado só em memória e não serve para outra tentativa:
  // revoga essa autorização (se der) e descarta o cliente.
  private async persisting<T>(login: (gw: TelegramGateway) => Promise<T>): Promise<T> {
    const link = this.link()
    const receivedAt = this.mainReceivedAt(link)
    const gw = await this.guard(link, link.gateway, receivedAt)
    try {
      return await this.guard(link, login(gw), receivedAt)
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

  // O prazo vale para cada mensagem (ou página), não para a leitura inteira.
  private async *history(
    peer: PeerRef,
    onProgress: (fetched: number) => void,
    onFloodWait?: (seconds: number) => void
  ): AsyncIterable<TelegramMessage> {
    const link = this.link()
    const receivedAt = this.mainReceivedAt(link)
    const gw = await this.guard(link, link.gateway, receivedAt)
    // sem aviso próprio, o gateway usa o geral, que já passa por floodWait()
    const onWait =
      onFloodWait &&
      ((seconds: number): void => {
        this.floodWait(seconds)
        onFloodWait(seconds)
      })
    const messages = gw.iterHistory(peer, onProgress, onWait)[Symbol.asyncIterator]()
    try {
      for (;;) {
        const step = await this.guard(link, messages.next(), receivedAt)
        if (step.done) return
        yield step.value
      }
    } finally {
      // sem await: um iterador travado nunca responderia
      messages.return?.().catch(() => {})
    }
  }

  private async openOn(
    peer: PeerRef,
    messageId: number
  ): Promise<{ link: Link; handle: MediaHandle }> {
    const link = this.link()
    const handle = await this.guard(
      link,
      link.gateway.then((gw) => gw.openMedia(peer, messageId)),
      this.mainReceivedAt(link)
    )
    return { link, handle }
  }

  // Um handle aberto numa conexão que já caiu é reaberto na atual. O bloco vale-se só dos
  // bytes da conexão de download: a principal pode responder enquanto essa está morta.
  private async media(peer: PeerRef, messageId: number): Promise<MediaHandle> {
    let opened = this.openOn(peer, messageId)
    const { handle } = await opened
    return {
      sizeBytes: handle.sizeBytes,
      mimeType: handle.mimeType,
      fetchBlock: async (index) => {
        let media = await opened.catch(() => null)
        if (!media || media.link !== this.current) {
          opened = this.openOn(peer, messageId)
          media = await opened
        }
        const source = media.handle
        return this.guard(
          media.link,
          source.fetchBlock(index),
          () => source.lastReceivedAt?.() ?? 0
        )
      }
    }
  }
}
