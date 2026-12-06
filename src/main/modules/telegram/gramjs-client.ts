import { TelegramClient } from 'telegram'
import { PromisedNetSockets } from 'telegram/extensions'
import { LogLevel } from 'telegram/extensions/Logger'
import { StringSession } from 'telegram/sessions'

const CONNECT_TIMEOUT_MS = 30_000

/** Os sockets TCP de um cliente: anotam quando chega cada byte e somem com ele. */
export type Sockets = { closed: boolean; open: Set<PromisedNetSockets> }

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
export type ClientInternals = {
  _sender?: Sender
  _exportedSenderPromises?: Map<number, Promise<Sender | undefined>>
  _exportedSenderReleaseTimeouts?: Map<number, NodeJS.Timeout>
  _errorHandler?: (error: Error) => Promise<void>
  _connectSender?: (...args: unknown[]) => Promise<Sender>
}

/** Quando chegou o último byte pela conexão atual do sender (0 se nenhum). */
export function receivedAt(sender: unknown): number {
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
export async function shutdown(client: TelegramClient, sockets: Sockets): Promise<void> {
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

/** O que as fatias do gateway (login, leitura, arquivos) compartilham. */
export type GramjsContext = {
  client: TelegramClient
  session: StringSession
  sockets: Sockets
  apiId: number
  apiHash: string
  onFloodWait?: (seconds: number) => void
}

/**
 * Conecta antes de devolver o gateway: sem rede (ou sem resposta em 30 s), rejeita com
 * `TELEGRAM_CONNECT_FAILED`.
 */
export async function openClient(
  creds: { apiId: number; apiHash: string; session: string },
  onFloodWait?: (sec: number) => void
): Promise<GramjsContext> {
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
  return { client, session, sockets, apiId, apiHash, onFloodWait }
}
