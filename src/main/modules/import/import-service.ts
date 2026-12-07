import { randomUUID } from 'node:crypto'
import type { ChatSummary, ImportSummary } from '../../../shared/types'
import { toDataUrl, type CatalogRepository, type CoverStore } from '../catalog'
import {
  classify,
  pruneEmpty,
  type ClassifiedCourse,
  type DraftNode,
  type RawMessage
} from '../course-structure'
import type { PeerRef, TelegramChat, TelegramGateway } from '../telegram'
import { LatestOnly, whileCurrent } from './latest-only'

export type { ImportSummary }

/** Para onde vão o progresso e as esperas do Telegram de uma análise. */
export type AnalysisListeners = {
  onProgress(fetched: number): void
  onFloodWait(seconds: number): void
}

/** Estável entre listas e sem `accessHash`. */
const chatId = (peer: PeerRef): string => `${peer.kind}:${peer.id}`

type Draft = {
  peer: PeerRef
  title: string
  course: ClassifiedCourse
  lastMessageId: number
  photo: Buffer | null
}

const countLessons = (nodes: DraftNode[]): number =>
  nodes.reduce((sum, node) => sum + node.lessons.length + countLessons(node.children), 0)

export class ImportService {
  private readonly drafts = new Map<string, Draft>()
  /** Os chats da última lista, pelo id opaco que a tela recebe. */
  private chats = new Map<string, TelegramChat>()
  private readonly analyses = new LatestOnly()
  /** Fotos do seletor, pelo id do chat; guardam também a falta de foto. */
  private readonly photos = new Map<string, Promise<string | null>>()
  /** O rascunho da sessão de importação: um por vez. */
  private current: string | null = null

  constructor(
    private readonly gw: TelegramGateway,
    private readonly catalog: CatalogRepository,
    private readonly covers?: CoverStore
  ) {}

  /** Abortada, para na próxima mensagem, não guarda rascunho e rejeita com `CANCELLED`. */
  async analyze(
    chat: TelegramChat,
    onProgress: (fetched: number) => void,
    signal?: AbortSignal,
    onFloodWait?: (seconds: number) => void
  ): Promise<ImportSummary> {
    const assertWanted = (): void => {
      if (signal?.aborted) throw new Error('CANCELLED')
    }
    assertWanted()
    this.assertNotImported(chat.peer)

    const messages: RawMessage[] = []
    let lastMessageId = 0
    for await (const message of this.gw.iterHistory(chat.peer, onProgress, onFloodWait)) {
      // sair do laço encerra o iterador: nenhuma página a mais é pedida
      assertWanted()
      messages.push(message)
      lastMessageId = Math.max(lastMessageId, message.id)
    }
    assertWanted()

    const course = classify(messages)
    const lessons = countLessons(course.modules) + course.unassigned.length
    if (!lessons) throw new Error('NO_VIDEOS')

    assertWanted()
    // a photo is decoration: its failure never fails the analysis
    const photo = await this.fetchPhoto(chat.peer)
    assertWanted()

    const draftId = randomUUID()
    this.drafts.set(draftId, { peer: chat.peer, title: chat.title, course, lastMessageId, photo })
    return {
      draftId,
      title: chat.title,
      strategy: course.strategy,
      modules: pruneEmpty(course.modules).length,
      lessons,
      unassigned: course.unassigned.length,
      extras: course.extras.map(({ messageId, title }) => ({ messageId, title })),
      coverDataUrl: photo ? toDataUrl(photo) : null,
      materials: course.materials.length
    }
  }

  /**
   * Só a análise mais recente vale: começar uma cancela a anterior, que rejeita com
   * `CANCELLED` e não emite mais nada, e descarta o rascunho que houver.
   */
  async analyzeLatest(chat: ChatSummary, listeners: AnalysisListeners): Promise<ImportSummary> {
    const signal = this.analyses.next()
    this.discardCurrent()
    // só chats da última lista: a tela não tem como pedir outro
    const listed = this.chats.get(chat.id)
    if (!listed) throw new Error('CHAT_NOT_FOUND')
    const summary = await this.analyze(
      listed,
      whileCurrent(signal, (fetched: number) => listeners.onProgress(fetched)),
      signal,
      whileCurrent(signal, (seconds: number) => listeners.onFloodWait(seconds))
    )
    this.current = summary.draftId
    return summary
  }

  /** Os chats da conta, sem a identidade do Telegram. Uma nova lista substitui a anterior. */
  async listChats(): Promise<ChatSummary[]> {
    const chats = await this.gw.listChats()
    this.chats = new Map(chats.map((chat) => [chatId(chat.peer), chat]))
    return chats.map((chat) => ({ id: chatId(chat.peer), title: chat.title, kind: chat.kind }))
  }

  /** A foto de um chat da última lista como `data:` URL; null sem foto, falha ou chat desconhecido. */
  chatPhoto(id: string): Promise<string | null> {
    const chat = this.chats.get(id)
    if (!chat) return Promise.resolve(null)
    let photo = this.photos.get(id)
    if (!photo) {
      photo = this.fetchPhoto(chat.peer).then((image) => (image ? toDataUrl(image) : null))
      this.photos.set(id, photo)
    }
    return photo
  }

  /** Interrompe a análise em curso e descarta o rascunho que houver. Sem nada, não faz nada. */
  cancel(): void {
    this.analyses.cancel()
    this.discardCurrent()
  }

  save(draftId: string, options: { includeExtras?: boolean } = {}): string {
    const draft = this.drafts.get(draftId)
    if (!draft) throw new Error('DRAFT_NOT_FOUND')
    const { peer, title, course, lastMessageId, photo } = draft
    this.assertNotImported(peer)
    const courseId = this.catalog.saveImportedCourse(
      peer,
      title,
      {
        ...course,
        modules: pruneEmpty(course.modules),
        unassigned: options.includeExtras
          ? [...course.unassigned, ...course.extras]
          : course.unassigned
      },
      lastMessageId
    )
    this.storeCover(courseId, photo)
    // only after the catalog save succeeded: a failed save can be retried
    this.drafts.delete(draftId)
    if (this.current === draftId) this.current = null
    return courseId
  }

  private async fetchPhoto(peer: PeerRef): Promise<Buffer | null> {
    try {
      return await this.gw.chatPhoto(peer)
    } catch {
      return null
    }
  }

  /** Best effort: the course is already saved, a missing cover only means the generated one. */
  private storeCover(courseId: string, photo: Buffer | null): void {
    if (!this.covers) return
    try {
      const path = photo ? this.covers.save(courseId, photo) : null
      this.catalog.setCover(courseId, path, Date.now())
    } catch {
      // ignored on purpose
    }
  }

  private discardCurrent(): void {
    if (this.current) this.drafts.delete(this.current)
    this.current = null
  }

  private assertNotImported(peer: PeerRef): void {
    if (this.catalog.findCourseByPeer(peer)) throw new Error('ALREADY_IMPORTED')
  }
}
