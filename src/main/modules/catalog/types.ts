import type { PeerRef } from '../../../shared/types'

export type StructureLesson = {
  id: string
  code: string | null
  number: string | null
  title: string
  durationSec: number
}

export type StructureNode = {
  id: string
  kind: 'module' | 'section'
  number: string | null
  title: string
  children: StructureNode[]
  lessons: StructureLesson[]
}

export type CourseStructure = {
  id: string
  title: string
  strategy: string
  speed: number
  modules: StructureNode[]
  unassigned: StructureLesson[]
}

export type CourseSummary = { id: string; title: string; lessons: StructureLesson[] }

export type CatalogLesson = StructureLesson & {
  courseId: string
  peer: PeerRef
  messageId: number
  sizeBytes: number
  mimeType: string
}
