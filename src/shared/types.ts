/** Como o curso foi organizado: pelo guia, pelas legendas ou pela ordem das mensagens. */
export type CourseStrategy = 'guide' | 'captions' | 'chronological'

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
  /** Foto do chat como `data:` URL; null usa a capa gerada. */
  coverUrl: string | null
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
  /** Vídeos fora do curso (provável propaganda do fim do chat); o usuário pode incluí-los. */
  extras: { messageId: number; title: string }[]
  /** Foto do chat como `data:` URL, ou null (a tela usa a capa gerada). */
  coverDataUrl: string | null
  materials: number
}

/** Um chat que pode virar curso. `id` é opaco para a tela. */
export type ChatSummary = { id: string; title: string; kind: 'channel' | 'group' }

/** O que conta no limite do cache de vídeo (aulas offline ficam de fora). */
export type CacheUsage = { usedBytes: number; limitBytes: number }

/** Um módulo (ou seção) disponível offline. */
export type OfflineModule = {
  nodeId: string
  courseId: string
  courseTitle: string
  title: string
  number: string | null
  lessonCount: number
  cachedBytes: number
  totalBytes: number
  /** `downloading`: baixando agora ou na fila; `paused`: incompleto e parado; `done`: tudo no disco. */
  state: 'downloading' | 'paused' | 'done'
}

/** Um pacote de materiais do curso: um arquivo ou as partes que formam um arquivo. */
export type MaterialPackageView = {
  id: string
  name: string
  kind: 'zip' | 'archive' | 'file'
  parts: number
  sizeBytes: number
  state: 'pending' | 'downloading' | 'ready' | 'failed'
}

export type MaterialLinkView = {
  kind: 'lesson' | 'node' | 'course'
  id: string
  /** Para a tela: "Aula 4.2 · Título", o título do módulo ou seção, ou "Materiais do curso". */
  label: string
}

export type MaterialFileView = {
  id: string
  name: string
  relPath: string
  packageName: string
  link: MaterialLinkView
  linkedBy: 'rule' | 'manual'
}

export type CourseMaterials = { packages: MaterialPackageView[]; files: MaterialFileView[] }

/** Os materiais de uma aula, do mais específico ao mais geral. */
export type LessonMaterialGroup = {
  scope: 'lesson' | 'section' | 'module' | 'course'
  label: string
  files: MaterialFileView[]
}
