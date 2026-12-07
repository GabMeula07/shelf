/** Como o Telegram endereça um chat: `chat` é o grupo básico; canais e supergrupos são `channel`. */
export type PeerRef = { kind: 'channel' | 'chat'; id: string; accessHash: string | null }

/** Um chat da conta. `kind` é o que a tela mostra: um supergrupo é `peer.kind: 'channel'`, `kind: 'group'`. */
export type TelegramChat = { peer: PeerRef; title: string; kind: 'channel' | 'group' }

/** Uma mensagem do histórico, já fora dos tipos do GramJS. */
export type TelegramMessage = {
  id: number
  date: number
  text: string
  media: null | {
    /**
     * `'video'` quando o Telegram marcou o documento como vídeo (DocumentAttributeVideo);
     * o resto é `'document'`. Quem decide o que é aula é o course-structure.
     */
    kind: 'video' | 'document'
    fileName: string | null
    mimeType: string
    sizeBytes: number
    durationSec: number | null
  }
}

export type MediaHandle = {
  sizeBytes: number
  mimeType: string
  /** Bloco de 1 MiB de índice `index`; o último pode ser menor. */
  fetchBlock(index: number): Promise<Buffer>
  /**
   * `Date.now()` do último byte recebido pela conexão que traz os blocos (0 se nenhum).
   * É o sinal de vida de `fetchBlock`: um bloco lento mas que avança não é tido como travado.
   */
  lastReceivedAt?(): number
}

export interface TelegramAuth {
  isAuthorized(): Promise<boolean>
  sendCode(phone: string): Promise<void>
  signIn(code: string): Promise<'ok' | 'needs-password'>
  checkPassword(password: string): Promise<void>
  /** Revoga no Telegram a autorização deste cliente. */
  logOut?(): Promise<void>
}

export interface TelegramReader {
  listChats(): Promise<TelegramChat[]>
  /** Do mais antigo ao mais novo. `onFloodWait` substitui o aviso geral nesta leitura. */
  iterHistory(
    peer: PeerRef,
    onProgress: (fetched: number) => void,
    onFloodWait?: (seconds: number) => void
  ): AsyncIterable<TelegramMessage>
  /** Miniatura do perfil do chat (JPEG); `null` quando o chat não tem foto; rejeita se a busca falhou (rede, sessão). */
  chatPhoto(peer: PeerRef): Promise<Buffer | null>
}

export interface TelegramFiles {
  openMedia(peer: PeerRef, messageId: number): Promise<MediaHandle>
}

export interface TelegramGateway extends TelegramAuth, TelegramReader, TelegramFiles {
  /** Encerra a conexão. */
  close?(): Promise<void>
  /**
   * `Date.now()` do último byte recebido pela conexão principal (0 se nenhum), a dos
   * pedidos que não são blocos. O GramJS manda ping nela a cada 9 s.
   */
  lastReceivedAt?(): number
}
