import type { CourseStructure, StructureLesson, StructureNode } from '../catalog'
import { sameNode, sameNumber, splitNumber } from '../course-structure'

/** A que o arquivo fica ligado: uma aula, um módulo ou seção, ou o curso inteiro. */
export type LinkTarget = { kind: 'lesson' | 'node' | 'course'; id: string }

const descendants = (nodes: StructureNode[]): StructureNode[] =>
  nodes.flatMap((node) => [node, ...descendants(node.children)])

const lessonsOf = (nodes: StructureNode[]): StructureLesson[] =>
  nodes.flatMap((node) => [...node.lessons, ...lessonsOf(node.children)])

// só uma extensão que começa por letra: "4.2" não perde o ".2"
const withoutExtension = (name: string): string => name.replace(/\.[A-Za-z][A-Za-z0-9]{0,4}$/, '')

/**
 * Do mais ao menos confiável: (1) o nome começa com o número de uma única aula, dentro do
 * módulo ou seção que as pastas indicam, se indicam algum; (2) a pasta mais funda que casa
 * com um módulo ou seção; (3) o curso.
 */
export function linkFile(relPath: string, structure: CourseStructure): LinkTarget {
  const segments = relPath.split('/').filter(Boolean)
  const fileName = segments.pop() ?? ''

  // cada pasta só procura dentro da anterior que casou: pastas de fora do curso são puladas
  let scope: StructureNode | null = null
  for (const folder of segments) {
    const candidates: StructureNode[] = descendants(scope ? scope.children : structure.modules)
    const wanted = splitNumber(folder)
    const match = candidates.find((candidate) => sameNode(wanted, candidate))
    if (match) scope = match
  }

  const number = splitNumber(withoutExtension(fileName)).number
  if (number !== null) {
    const pool = scope
      ? lessonsOf([scope])
      : [...lessonsOf(structure.modules), ...structure.unassigned]
    const found = pool.filter(
      (lesson) => lesson.number !== null && sameNumber(lesson.number, number)
    )
    if (found.length === 1) return { kind: 'lesson', id: found[0].id }
  }

  return scope ? { kind: 'node', id: scope.id } : { kind: 'course', id: structure.id }
}
