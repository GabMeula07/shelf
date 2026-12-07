import type { CourseStrategy } from '../../../shared/types'

/**
 * O chat de origem como está gravado em `courses.peer_json` (forma do CoursePeer do telegram).
 * Os valores de `kind` são os gravados: mudá-los exige migração.
 */
export type CoursePeer = { kind: 'channel' | 'chat'; id: string; accessHash: string | null }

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

export type CatalogNode = {
  id: string
  courseId: string
  courseTitle: string
  title: string
  number: string | null
  /** Todas as aulas do nó, na ordem do curso, das seções também. */
  lessonIds: string[]
}

export type CourseStructure = {
  id: string
  title: string
  strategy: string
  speed: number
  modules: StructureNode[]
  unassigned: StructureLesson[]
}

export type CourseSummary = {
  id: string
  title: string
  lessons: StructureLesson[]
  /** Caminho da foto do chat em disco, se houver. */
  coverPath: string | null
}

export type CatalogMaterial = {
  id: string
  messageId: number
  fileName: string
  sizeBytes: number
}

export type CatalogLesson = StructureLesson & {
  courseId: string
  peer: CoursePeer
  messageId: number
  sizeBytes: number
  mimeType: string
}

// O que o catálogo grava de um curso importado. Mesma forma que course-structure produz:
// o catálogo não depende daquele módulo, e o compilador confere a chamada em modules/import.
export type ImportedLesson = {
  messageId: number
  code: string | null
  number: string | null
  title: string
  durationSec: number
  sizeBytes: number
  mimeType: string
  classifiedBy: 'guide' | 'caption' | 'chronological'
}

export type ImportedNode = {
  kind: 'module' | 'section'
  number: string | null
  title: string
  children: ImportedNode[]
  lessons: ImportedLesson[]
}

export type ImportedMaterial = {
  messageId: number
  code: string | null
  fileName: string
  sizeBytes: number
}

export type ImportedCourse = {
  strategy: CourseStrategy
  modules: ImportedNode[]
  unassigned: ImportedLesson[]
  materials: ImportedMaterial[]
}
