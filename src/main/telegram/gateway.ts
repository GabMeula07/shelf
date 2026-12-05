import type { PeerRef, RawMessage } from '../../shared/types'

export type ChatSummary = { peer: PeerRef; title: string; kind: 'channel' | 'group' }

export type MediaHandle = {
  sizeBytes: number
  mimeType: string
  /** Bloco de 1 MiB de índice `index`; o último pode ser menor. */
  fetchBlock(index: number): Promise<Buffer>
}

export interface TelegramGateway {
  isAuthorized(): Promise<boolean>
  sendCode(phone: string): Promise<void>
  signIn(code: string): Promise<'ok' | 'needs-password'>
  checkPassword(password: string): Promise<void>
  listChats(): Promise<ChatSummary[]>
  /** Do mais antigo ao mais novo. `onFloodWait` substitui o aviso geral nesta leitura. */
  iterHistory(
    peer: PeerRef,
    onProgress: (fetched: number) => void,
    onFloodWait?: (seconds: number) => void
  ): AsyncIterable<RawMessage>
  openMedia(peer: PeerRef, messageId: number): Promise<MediaHandle>
  /** Revoga no Telegram a autorização deste cliente. */
  logOut?(): Promise<void>
  /** Encerra a conexão. */
  close?(): Promise<void>
}
