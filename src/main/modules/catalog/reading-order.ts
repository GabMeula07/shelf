import type { CourseStructure, StructureLesson, StructureNode } from './types'

// pre-order: the node's own lessons, then its children
const nodesInOrder = (nodes: StructureNode[]): StructureLesson[] =>
  nodes.flatMap((node) => [...node.lessons, ...nodesInOrder(node.children)])

export function readingOrder(
  c: Pick<CourseStructure, 'modules' | 'unassigned'>
): StructureLesson[] {
  return [...nodesInOrder(c.modules), ...c.unassigned]
}
