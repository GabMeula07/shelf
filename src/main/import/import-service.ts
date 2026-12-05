import { randomUUID } from 'node:crypto'
import type {
  ClassifiedCourse,
  DraftNode,
  ImportSummary,
  PeerRef,
  RawMessage
} from '../../shared/types'
import type { CatalogRepository } from '../modules/catalog'
import { classify } from '../modules/course-structure'
import type { ChatSummary, TelegramGateway } from '../modules/telegram'

export type { ImportSummary }

type Draft = { peer: PeerRef; title: string; course: ClassifiedCourse; lastMessageId: number }

const countLessons = (nodes: DraftNode[]): number =>
  nodes.reduce((sum, node) => sum + node.lessons.length + countLessons(node.children), 0)

// the guide may list lessons that no longer exist, leaving empty branches behind
const prune = (nodes: DraftNode[]): DraftNode[] =>
  nodes
    .map((node) => ({ ...node, children: prune(node.children) }))
    .filter((node) => node.lessons.length || node.children.length)

export class ImportService {
  private readonly drafts = new Map<string, Draft>()

  constructor(
    private readonly gw: TelegramGateway,
    private readonly catalog: CatalogRepository
  ) {}

  /** Abortada, para na próxima mensagem, não guarda rascunho e rejeita com `CANCELLED`. */
  async analyze(
    chat: ChatSummary,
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

    const draftId = randomUUID()
    this.drafts.set(draftId, { peer: chat.peer, title: chat.title, course, lastMessageId })
    return {
      draftId,
      title: chat.title,
      strategy: course.strategy,
      modules: prune(course.modules).length,
      lessons,
      unassigned: course.unassigned.length,
      materials: course.materials.length
    }
  }

  save(draftId: string): string {
    const draft = this.drafts.get(draftId)
    if (!draft) throw new Error('DRAFT_NOT_FOUND')
    const { peer, title, course, lastMessageId } = draft
    this.assertNotImported(peer)
    const courseId = this.catalog.saveImportedCourse(
      peer,
      title,
      { ...course, modules: prune(course.modules) },
      lastMessageId
    )
    // only after the catalog save succeeded: a failed save can be retried
    this.drafts.delete(draftId)
    return courseId
  }

  discard(draftId: string): void {
    this.drafts.delete(draftId)
  }

  private assertNotImported(peer: PeerRef): void {
    if (this.catalog.findCourseByPeer(peer)) throw new Error('ALREADY_IMPORTED')
  }
}
