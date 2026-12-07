// O modelo de course-structure: mensagens entram, a árvore do curso sai.
import type { CourseStrategy } from '../../../shared/types'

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
  strategy: CourseStrategy
  modules: DraftNode[]
  unassigned: DraftLesson[]
  /** Vídeos sem código depois da última aula do guia (provável propaganda): ficam fora do curso. */
  extras: DraftLesson[]
  materials: DraftMaterial[]
}
