import type { DraftNode } from '../../../shared/types'

/** Remove nós sem aula na subárvore: o guia pode listar aulas que não existem mais. */
export const pruneEmpty = (nodes: DraftNode[]): DraftNode[] =>
  nodes
    .map((node) => ({ ...node, children: pruneEmpty(node.children) }))
    .filter((node) => node.lessons.length || node.children.length)
