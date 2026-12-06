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
