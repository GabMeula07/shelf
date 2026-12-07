// Módulo puro: os destinos do menu "Mover para…" (a alternativa de teclado ao arrastar).
import type { CourseTree, NodeView } from '../../../shared/types'
import { heading } from '../course-view'
import type { Dragged } from './drop'

export type MoveTarget = {
  label: string
  parentId: string | null
  kind: 'module' | 'section' | 'root'
}

const UNASSIGNED: MoveTarget = { label: 'Sem módulo', parentId: null, kind: 'root' }
const ROOT: MoveTarget = { label: 'Módulo (nível raiz)', parentId: null, kind: 'root' }

/** O pai atual do item: o id do nó que o contém, `null` na raiz ou em "Sem módulo", `undefined` se não existe. */
function currentParent(tree: CourseTree, dragged: Dragged): string | null | undefined {
  if (dragged.type === 'lesson') {
    if (tree.unassigned.some((lesson) => lesson.id === dragged.id)) return null
    const holder = allNodes(tree).find((n) => n.lessons.some((lesson) => lesson.id === dragged.id))
    return holder?.id
  }
  for (const module of tree.modules) {
    if (module.id === dragged.id) return null
    if (module.children.some((child) => child.id === dragged.id)) return module.id
  }
  return undefined
}

/** Módulos e, logo depois de cada um, as seções dele: a ordem de leitura. */
const allNodes = (tree: CourseTree): NodeView[] =>
  tree.modules.flatMap((module) => [module, ...module.children])

export function moveTargets(tree: CourseTree, dragged: Dragged): MoveTarget[] {
  const parent = currentParent(tree, dragged)
  if (parent === undefined) return []

  if (dragged.type === 'lesson') {
    const nodes = allNodes(tree)
      .filter((n) => n.id !== parent)
      .map((n): MoveTarget => ({
        label: n.kind === 'section' ? `   ${heading(n)}` : heading(n),
        parentId: n.id,
        kind: n.kind
      }))
    return parent === null ? nodes : [...nodes, UNASSIGNED]
  }

  if (dragged.kind === 'module') {
    if (dragged.hasChildren) return []
    return tree.modules
      .filter((m) => m.id !== dragged.id)
      .map((m): MoveTarget => ({ label: heading(m), parentId: m.id, kind: 'module' }))
  }

  const modules = tree.modules
    .filter((m) => m.id !== parent)
    .map((m): MoveTarget => ({ label: heading(m), parentId: m.id, kind: 'module' }))
  return [...modules, ROOT]
}

/** A posição "no fim" da lista que recebe o item: é o que o menu usa, que não escolhe lugar. */
export function endPosition(tree: CourseTree, dragged: Dragged, target: MoveTarget): number {
  if (dragged.type === 'lesson') {
    if (target.parentId === null) return tree.unassigned.length
    return allNodes(tree).find((n) => n.id === target.parentId)?.lessons.length ?? 0
  }
  if (target.parentId === null) return tree.modules.length
  return tree.modules.find((m) => m.id === target.parentId)?.children.length ?? 0
}
