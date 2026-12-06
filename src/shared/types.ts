/** Como o curso foi organizado: pelo guia, pelas legendas ou pela ordem das mensagens. */
export type CourseStrategy = 'guide' | 'captions' | 'chronological'

export type PeerRef = { kind: 'channel' | 'chat'; id: string; accessHash: string | null }

export type LessonStatus = 'not-started' | 'in-progress' | 'completed'

export type LessonView = {
  id: string
  code: string | null
  number: string | null
  title: string
  durationSec: number
  status: LessonStatus
  /** De 1 a 99, só para aula em andamento com duração conhecida. */
  watchedPercent: number | null
}

export type NodeView = {
  id: string
  kind: 'module' | 'section'
  number: string | null
  title: string
  total: number
  completedCount: number
  children: NodeView[]
  lessons: LessonView[]
}

export type CourseTree = {
  id: string
  title: string
  strategy: string
  /** O curso inteiro, aulas sem módulo incluídas. */
  total: number
  completedCount: number
  percent: number
  modules: NodeView[]
  unassigned: LessonView[]
}

export type CourseCard = {
  id: string
  title: string
  total: number
  completedCount: number
  percent: number
  resume: { lessonId: string; title: string; resumeAtSec: number } | null
}

export type LessonPlayback = {
  lessonId: string
  courseId: string
  mimeType: string
  sizeBytes: number
  durationSec: number
  /** Onde a reprodução começa: a posição salva, ou 0 se a aula foi concluída. */
  resumeAtSec: number
  speed: number
  nextLessonId: string | null
  title: string
}

export type ImportSummary = {
  draftId: string
  title: string
  strategy: CourseStrategy
  modules: number
  /** Todas as aulas, inclusive as sem módulo. */
  lessons: number
  unassigned: number
  materials: number
}

export type ChatSummary = { peer: PeerRef; title: string; kind: 'channel' | 'group' }
