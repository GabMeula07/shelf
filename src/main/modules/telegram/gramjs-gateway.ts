import { Api, TelegramClient, helpers } from 'telegram'
import { PromisedNetSockets } from 'telegram/extensions'
import { LogLevel } from 'telegram/extensions/Logger'
import { StringSession } from 'telegram/sessions'
import type { PeerRef } from '../../../shared/types'
import type { TelegramMessage } from './gateway'
import type { ChatSummary, MediaHandle, TelegramGateway } from './gateway'
import { resumeOnFloodWait, withFileRefRetry, withFloodWait } from './retry'

const BLOCK_BYTES = 1024 * 1024

// O StringSession não guarda entidades entre reinícios: o peer sai sempre do PeerRef.
function toInputPeer(peer: PeerRef): Api.TypeInputPeer {
  if (peer.kind === 'chat') {
    return new Api.InputPeerChat({ chatId: helpers.returnBigInt(peer.id) })
  }
  if (peer.accessHash === null) throw new Error('MISSING_ACCESS_HASH')
  return new Api.InputPeerChannel({
    channelId: helpers.returnBigInt(peer.id),
    accessHash: helpers.returnBigInt(peer.accessHash)
  })
}

function toChatSummary(entity: unknown): ChatSummary | null {
  if (entity instanceof Api.Channel) {
    if (entity.left || !entity.accessHash) return null
    return {
      peer: { kind: 'channel', id: String(entity.id), accessHash: String(entity.accessHash) },
      title: entity.title,
      kind: entity.megagroup ? 'group' : 'channel'
    }
  }
  // Grupos migrados viraram supergrupos, que aparecem como Channel.
  if (entity instanceof Api.Chat && !entity.left && !entity.migratedTo) {
    return {
      peer: { kind: 'chat', id: String(entity.id), accessHash: null },
      title: entity.title,
      kind: 'group'
    }
  }
  return null
}

function documentOf(message: Api.Message | undefined): Api.Document | null {
  const media = message?.media
  if (!(media instanceof Api.MessageMediaDocument)) return null
  return media.document instanceof Api.Document ? media.document : null
}

function toRawMessage(message: Api.Message): TelegramMessage {
  const doc = documentOf(message)
  let media: TelegramMessage['media'] = null
  if (doc) {
    const video = doc.attributes.find((a) => a instanceof Api.DocumentAttributeVideo)
    const file = doc.attributes.find((a) => a instanceof Api.DocumentAttributeFilename)
    media = {
      kind: video || doc.mimeType.startsWith('video/') ? 'video' : 'document',
      fileName: file?.fileName ?? null,
      mimeType: doc.mimeType,
      sizeBytes: doc.size.toJSNumber(),
      durationSec: video ? Math.round(video.duration) : null
    }
  }
  return { id: message.id, date: message.date, text: message.message ?? '', media }
}

// Erros que significam "sessão inválida". Qualquer outro (rede, servidor) não é logout.
const LOGGED_OUT_ERRORS = [
  'AUTH_KEY_UNREGISTERED',
  'SESSION_REVOKED',
  'USER_DEACTIVATED',
  'SESSION_EXPIRED',
  'AUTH_KEY_DUPLICATED'
]

const CONNECT_TIMEOUT_MS = 30_000

/** Os sockets TCP de um cliente: anotam quando chega cada byte e somem com ele. */
type Sockets = { closed: boolean; open: Set<PromisedNetSockets> }

type TrackedSocket = PromisedNetSockets & { lastReceivedAt: number }

/**
 * Socket do GramJS (parâmetro público `networkSocket`) que anota quando chega cada byte.
 * Depois do fim do cliente, conectar nunca termina: qualquer laço do GramJS que ainda
 * tente reconectar fica parado ali, sem rede, sem timer e sem rejeição solta.
 */
function trackingSocket(sockets: Sockets): typeof PromisedNetSockets {
  return class TrackingSocket extends PromisedNetSockets {
    lastReceivedAt = 0

    override async connect(port: number, ip: string): Promise<unknown> {
      if (sockets.closed) return new Promise(() => {})
      sockets.open.add(this)
      try {
        return await super.connect(port, ip)
      } catch (error) {
        sockets.open.delete(this)
        throw error
      }
    }

    override async read(number: number): Promise<Buffer> {
      const data = await super.read(number)
      if (data.length > 0) this.lastReceivedAt = Date.now()
      return data
    }

    override async close(): Promise<void> {
      sockets.open.delete(this)
      await super.close()
    }
  }
}

type Sender = {
  _retries: number
  _connection?: { socket?: unknown }
  disconnect(): Promise<void>
}

// Campos privados do GramJS 2.26.22 usados aqui; os testes os exercitam de verdade.
type ClientInternals = {
  _sender?: Sender
  _exportedSenderPromises?: Map<number, Promise<Sender | undefined>>
  _exportedSenderReleaseTimeouts?: Map<number, NodeJS.Timeout>
  _errorHandler?: (error: Error) => Promise<void>
  _connectSender?: (...args: unknown[]) => Promise<Sender>
}

/** Quando chegou o último byte pela conexão atual do sender (0 se nenhum). */
function receivedAt(sender: unknown): number {
  const socket = (sender as Sender | undefined)?._connection?.socket
  return (socket as TrackedSocket | undefined)?.lastReceivedAt ?? 0
}

const CLIENT_CLOSED = 'CLIENT_CLOSED'

/**
 * Lugar dos timers que soltam um sender de outro DC 30 s depois do último uso. Depois do
 * fim, cancela todo timer novo: um pedido que já estava a caminho armaria um, e ele
 * reconectaria o sender e o pegaria de novo sem que ninguém esperasse o resultado.
 */
class NoReleaseTimers extends Map<number, NodeJS.Timeout> {
  override set(_: number, timer: NodeJS.Timeout): this {
    clearTimeout(timer)
    return this
  }
}

/**
 * Encerra o cliente de modo que nenhum laço de conexão do GramJS siga vivo. Com tentativas
 * sem limite, esses laços não olham se o cliente foi destruído:
 * - o do sender principal para na próxima volta com as tentativas zeradas;
 * - o de um sender de outro DC ainda conectando (`_connectSender`) não está ao nosso
 *   alcance: ele para na próxima conexão, que nunca termina (ver trackingSocket);
 * - pegar um sender de novo (`_borrowExportedSender`) passa a falhar com CLIENT_CLOSED, que
 *   o tratador de erros repassa: o laço que o espera termina em vez de tentar outra vez;
 * - o `disconnect()` do GramJS não desconecta os senders de outros DCs (usa Object.values
 *   num Map), nem cancela os timers deles: isso é feito aqui;
 * - os sockets ainda abertos (de senders que conectavam) são fechados.
 */
async function shutdown(client: TelegramClient, sockets: Sockets): Promise<void> {
  const internals = client as unknown as ClientInternals
  sockets.closed = true
  // Só CLIENT_CLOSED é repassado: o laço de ping e a reconexão do GramJS também chamam o
  // tratador, de promessas que ninguém espera, e lá um erro viraria rejeição solta.
  internals._errorHandler = async (error) => {
    if (error?.message === CLIENT_CLOSED) throw error
  }
  internals._connectSender = async () => {
    throw new Error(CLIENT_CLOSED)
  }
  if (internals._sender) internals._sender._retries = 0
  for (const timer of internals._exportedSenderReleaseTimeouts?.values() ?? []) {
    clearTimeout(timer)
  }
  internals._exportedSenderReleaseTimeouts = new NoReleaseTimers()
  for (const pending of internals._exportedSenderPromises?.values() ?? []) {
    pending
      .then((sender) => {
        if (!sender) return
        sender._retries = 0
        return sender.disconnect()
      })
      .catch(() => {})
  }
  await client.destroy().catch(() => {})
  // inclusive os de senders que ainda conectavam
  await Promise.all([...sockets.open].map((socket) => socket.close().catch(() => {})))
}

/** Só a primeira conexão tem prazo; uma que termine depois dele é encerrada. */
async function connectWithin(
  client: TelegramClient,
  sockets: Sockets,
  ms: number
): Promise<boolean> {
  const connecting = client.connect()
  let timer: NodeJS.Timeout | undefined
  const result = await Promise.race([
    connecting,
    new Promise<'late'>((resolve) => {
      timer = setTimeout(resolve, ms, 'late')
    })
  ]).catch(() => false as const)
  clearTimeout(timer)
  if (result === 'late') {
    connecting.then(() => shutdown(client, sockets)).catch(() => {})
    return false
  }
  return result
}

/**
 * Conecta antes de devolver o gateway: sem rede (ou sem resposta em 30 s), rejeita com
 * `TELEGRAM_CONNECT_FAILED`.
 * `onFloodWait` avisa as esperas que o GramJS não cumpre sozinho (acima de 60 s).
 */
export async function createGramjsGateway(
  creds: { apiId: number; apiHash: string; session: string },
  onSession: (s: string) => void,
  options: { onFloodWait?: (sec: number) => void } = {}
): Promise<TelegramGateway> {
  const { onFloodWait } = options
  const { apiId, apiHash } = creds
  const session = new StringSession(creds.session)
  // Esperas curtas (até floodSleepThreshold, 60 s) o próprio GramJS cumpre;
  // as maiores chegam como erro e são tratadas por retry.ts.
  // Tentativas sem limite: com limite, depois de uma queda longa (ou do notebook dormir)
  // o GramJS desiste de reconectar e todo pedido fica pendurado para sempre.
  const sockets: Sockets = { closed: false, open: new Set() }
  const client = new TelegramClient(session, apiId, apiHash, {
    connectionRetries: Infinity,
    networkSocket: trackingSocket(sockets)
  })
  client.setLogLevel(LogLevel.ERROR)
  if (!(await connectWithin(client, sockets, CONNECT_TIMEOUT_MS))) {
    await shutdown(client, sockets)
    throw new Error('TELEGRAM_CONNECT_FAILED')
  }

  // Login em andamento. Fica só em memória e nunca vai para log.
  let pending: { phoneNumber: string; phoneCodeHash: string } | null = null

  const signedIn = (): void => {
    pending = null
    onSession(session.save())
  }

  async function fetchDocument(peer: PeerRef, messageId: number): Promise<Api.Document> {
    const [message] = await client.getMessages(toInputPeer(peer), { ids: [messageId] })
    const doc = documentOf(message)
    if (!doc) throw new Error('NO_MEDIA')
    return doc
  }

  // Os métodos de login não esperam FLOOD_WAIT: pode levar horas e a tela precisa saber.
  return {
    // client.checkAuthorization() engole todo erro e faria "sem rede" parecer logout.
    async isAuthorized() {
      try {
        await client.invoke(new Api.updates.GetState())
        return true
      } catch (error) {
        const { code, errorMessage = '' } = error as { code?: number; errorMessage?: string }
        if (code === 401 || LOGGED_OUT_ERRORS.includes(errorMessage)) return false
        throw error
      }
    },

    async sendCode(phone) {
      const { phoneCodeHash } = await client.sendCode({ apiId, apiHash }, phone)
      pending = { phoneNumber: phone, phoneCodeHash }
    },

    async signIn(code) {
      if (!pending) throw new Error('CODE_NOT_REQUESTED')
      try {
        const result = await client.invoke(new Api.auth.SignIn({ ...pending, phoneCode: code }))
        if (result instanceof Api.auth.AuthorizationSignUpRequired) {
          throw new Error('SIGN_UP_REQUIRED')
        }
      } catch (error) {
        if ((error as { errorMessage?: string }).errorMessage === 'SESSION_PASSWORD_NEEDED') {
          return 'needs-password'
        }
        throw error
      }
      signedIn()
      return 'ok'
    },

    async checkPassword(password) {
      // O GramJS repete o pedido em laço até onError devolver true.
      let failure: Error | undefined
      try {
        await client.signInWithPassword(
          { apiId, apiHash },
          {
            password: async () => password,
            onError: async (error) => {
              failure = error
              return true
            }
          }
        )
      } catch (error) {
        throw failure ?? error
      }
      signedIn()
    },

    async listChats() {
      const dialogs = await withFloodWait(() => client.getDialogs({}), undefined, onFloodWait)
      return dialogs.flatMap((dialog) => toChatSummary(dialog.entity) ?? [])
    },

    async *iterHistory(peer, onProgress, onHistoryWait = onFloodWait) {
      const inputPeer = toInputPeer(peer)
      const history = resumeOnFloodWait<Api.Message>(
        (afterId) => client.iterMessages(inputPeer, { reverse: true, offsetId: afterId }),
        undefined,
        onHistoryWait
      )
      let fetched = 0
      for await (const message of history) {
        // Mensagens de serviço (entrada de membro, fixação etc.) ficam de fora.
        if (!(message instanceof Api.Message)) continue
        onProgress(++fetched)
        yield toRawMessage(message)
      }
    },

    async logOut() {
      await client.invoke(new Api.auth.LogOut())
    },

    close: () => shutdown(client, sockets),

    lastReceivedAt: () => receivedAt((client as unknown as ClientInternals)._sender),

    async openMedia(peer, messageId): Promise<MediaHandle> {
      let doc = await withFloodWait(() => fetchDocument(peer, messageId), undefined, onFloodWait)
      const sizeBytes = doc.size.toJSNumber()
      // O sender (conexão própria, mesmo no DC da conta) que traz os blocos.
      let downloads: unknown

      async function download(index: number): Promise<Buffer> {
        downloads = await client.getSender(doc.dcId)
        const blocks = client.iterDownload({
          file: new Api.InputDocumentFileLocation({
            id: doc.id,
            accessHash: doc.accessHash,
            fileReference: doc.fileReference,
            thumbSize: ''
          }),
          offset: helpers.returnBigInt(index * BLOCK_BYTES),
          // O GramJS limita cada pedido a 512 KiB e junta os pedaços até chunkSize.
          requestSize: BLOCK_BYTES,
          limit: 1,
          dcId: doc.dcId,
          fileSize: doc.size
        })
        for await (const block of blocks) {
          // Um bloco curto corromperia o cache sem ninguém perceber.
          if (block.length !== Math.min(BLOCK_BYTES, sizeBytes - index * BLOCK_BYTES)) break
          return block
        }
        throw new Error('INCOMPLETE_BLOCK')
      }

      return {
        sizeBytes,
        mimeType: doc.mimeType,
        lastReceivedAt: () => receivedAt(downloads),
        async fetchBlock(index) {
          if (!Number.isInteger(index) || index < 0 || index * BLOCK_BYTES >= sizeBytes) {
            throw new RangeError(`block ${index} out of range`)
          }
          return withFloodWait(
            () =>
              withFileRefRetry(
                () => download(index),
                async () => {
                  doc = await fetchDocument(peer, messageId)
                }
              ),
            undefined,
            onFloodWait
          )
        }
      }
    }
  }
}
