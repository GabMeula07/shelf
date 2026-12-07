import type { CourseTree, NodeView } from '../../../shared/types'
import { heading } from '../course-view'

export type LinkOption = {
  key: string
  kind: 'lesson' | 'node' | 'course'
  id: string
  label: string
  /** Recuo na lista: o curso e os módulos em 0, o que está dentro deles a mais. */
  depth: 0 | 1 | 2
}

const nodeOptions = (node: NodeView, depth: 0 | 1): LinkOption[] => [
  { key: `node:${node.id}`, kind: 'node', id: node.id, label: heading(node), depth },
  ...node.lessons.map((lesson): LinkOption => ({
    key: `lesson:${lesson.id}`,
    kind: 'lesson',
    id: lesson.id,
    label: heading(lesson),
    depth: (depth + 1) as 1 | 2
  })),
  ...node.children.flatMap((child) => nodeOptions(child, 1))
]

/** Onde um material pode ser ligado: o curso, cada módulo e seção, cada aula. */
export function linkOptions(tree: CourseTree): LinkOption[] {
  return [
    {
      key: `course:${tree.id}`,
      kind: 'course',
      id: tree.id,
      label: 'Materiais do curso',
      depth: 0
    },
    ...tree.modules.flatMap((module) => nodeOptions(module, 0)),
    ...tree.unassigned.map((lesson): LinkOption => ({
      key: `lesson:${lesson.id}`,
      kind: 'lesson',
      id: lesson.id,
      label: heading(lesson),
      depth: 0
    }))
  ]
}
