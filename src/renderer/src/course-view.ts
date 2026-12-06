import type { CourseTree, LessonView, NodeView } from '../../shared/types'

/** As aulas na ordem em que a tela do curso as mostra: de cada nó, as suas e depois as dos filhos. */
function readingOrder(nodes: NodeView[]): LessonView[] {
  return nodes.flatMap((node) => [...node.lessons, ...readingOrder(node.children)])
}

/** A aula para "Continuar": a em andamento, senão a primeira não iniciada. */
export function nextLesson(tree: CourseTree): LessonView | null {
  const lessons = [...readingOrder(tree.modules), ...tree.unassigned]
  return (
    lessons.find((lesson) => lesson.status === 'in-progress') ??
    lessons.find((lesson) => lesson.status === 'not-started') ??
    null
  )
}

export const heading = (item: { number: string | null; title: string }): string =>
  item.number ? `${item.number} ${item.title}` : item.title

function findContainer(nodes: NodeView[], lessonId: string): NodeView | null {
  for (const node of nodes) {
    if (node.lessons.some((lesson) => lesson.id === lessonId)) return node
    const inside = findContainer(node.children, lessonId)
    if (inside) return inside
  }
  return null
}

/** O módulo ou seção que contém a aula, com as aulas dele; `null` se a aula não está no curso. */
export function sectionOf(
  tree: CourseTree,
  lessonId: string
): { title: string; lessons: LessonView[] } | null {
  const node = findContainer(tree.modules, lessonId)
  if (node) return { title: heading(node), lessons: node.lessons }
  if (tree.unassigned.some((lesson) => lesson.id === lessonId)) {
    return { title: 'Sem módulo', lessons: tree.unassigned }
  }
  return null
}
