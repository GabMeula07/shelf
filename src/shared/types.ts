export type PathSegment = { level: number; number: string | null; title: string }

export type ParsedCaption = {
  code: string | null
  number: string | null
  title: string
  path: PathSegment[]
}

export type RawMessage = {
  id: number
  date: number
  text: string
  media: null | {
    kind: 'video' | 'document'
    fileName: string | null
    mimeType: string
    sizeBytes: number
    durationSec: number | null
  }
}

export type ClassifiedBy = 'guide' | 'caption' | 'chronological'

export type DraftLesson = {
  messageId: number
  code: string | null
  number: string | null
  title: string
  durationSec: number
  sizeBytes: number
  mimeType: string
  classifiedBy: ClassifiedBy
}

export type DraftNode = {
  kind: 'module' | 'section'
  number: string | null
  title: string
  children: DraftNode[]
  lessons: DraftLesson[]
}

export type DraftMaterial = {
  messageId: number
  code: string | null
  fileName: string
  sizeBytes: number
}

export type ClassifiedCourse = {
  strategy: 'guide' | 'captions' | 'chronological'
  modules: DraftNode[]
  unassigned: DraftLesson[]
  materials: DraftMaterial[]
}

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

export type CacheEntry = {
  lessonId: string
  sizeBytes: number
  totalBlocks: number
  present: Uint8Array
  bytesCached: number
  lastAccess: number
}

export type ImportSummary = {
  draftId: string
  title: string
  strategy: ClassifiedCourse['strategy']
  modules: number
  /** Todas as aulas, inclusive as sem módulo. */
  lessons: number
  unassigned: number
  materials: number
}

export type ChatSummary = { peer: PeerRef; title: string; kind: 'channel' | 'group' }
