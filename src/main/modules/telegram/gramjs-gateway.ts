import type { ClientInternals } from './gramjs-client'
import { openClient, receivedAt, shutdown } from './gramjs-client'
import { gramjsAuth } from './gramjs-auth'
import { gramjsFiles } from './gramjs-files'
import { gramjsReader } from './gramjs-reader'
import type { TelegramGateway } from './gateway'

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
  const ctx = await openClient(creds, options.onFloodWait)
  return {
    ...gramjsAuth(ctx, onSession),
    ...gramjsReader(ctx),
    ...gramjsFiles(ctx),
    close: () => shutdown(ctx.client, ctx.sockets),
    lastReceivedAt: () => receivedAt((ctx.client as unknown as ClientInternals)._sender)
  }
}
