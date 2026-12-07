import { describe, expect, it } from 'vitest'
import { moveTargets } from '../../src/renderer/src/organize/targets'
import type { CourseTree, LessonView, NodeView } from '../../src/shared/types'

const l = (id: string): LessonView => ({
  id,
  code: null,
  number: null,
  title: id,
  durationSec: 1,
  status: 'not-started',
  watchedPercent: null
})
const n = (
  id: string,
  kind: 'module' | 'section',
  lessons: LessonView[] = [],
  children: NodeView[] = []
): NodeView => ({
  id,
  kind,
  number: null,
  title: id,
  total: 0,
  completedCount: 0,
  children,
  lessons
})

// A [a1, seção S [s1]], B [], C [], sem módulo [u1]
const tree: CourseTree = {
  id: 'c',
  title: 'C',
  strategy: 'guide',
  total: 3,
  completedCount: 0,
  percent: 0,
  modules: [
    n('A', 'module', [l('a1')], [n('S', 'section', [l('s1')])]),
    n('B', 'module'),
    n('C', 'module')
  ],
  unassigned: [l('u1')]
}

const ids = (list: { parentId: string | null }[]): (string | null)[] => list.map((t) => t.parentId)

describe('moveTargets', () => {
  it('aula numa seção: todos os outros nós e "Sem módulo", na ordem de leitura, sem a seção atual', () => {
    const targets = moveTargets(tree, { type: 'lesson', id: 's1' })
    expect(ids(targets)).toEqual(['A', 'B', 'C', null])
    expect(targets.at(-1)).toEqual({ label: 'Sem módulo', parentId: null, kind: 'root' })
  })
  it('aula num módulo: lista as seções recuadas e não lista o módulo atual', () => {
    const targets = moveTargets(tree, { type: 'lesson', id: 'a1' })
    expect(ids(targets)).toEqual(['S', 'B', 'C', null])
    expect(targets[0]).toMatchObject({ label: '   S', kind: 'section' })
  })
  it('aula sem módulo: não oferece "Sem módulo"', () => {
    const targets = moveTargets(tree, { type: 'lesson', id: 'u1' })
    expect(ids(targets)).toEqual(['A', 'S', 'B', 'C'])
  })
  it('módulo com seções não tem destino; sem seções pode virar seção dos outros módulos', () => {
    expect(moveTargets(tree, { type: 'node', id: 'A', kind: 'module', hasChildren: true })).toEqual(
      []
    )
    const targets = moveTargets(tree, { type: 'node', id: 'B', kind: 'module', hasChildren: false })
    expect(ids(targets)).toEqual(['A', 'C'])
    expect(targets.every((t) => t.kind === 'module')).toBe(true)
  })
  it('seção: os outros módulos e o nível raiz, nunca o pai atual', () => {
    const targets = moveTargets(tree, {
      type: 'node',
      id: 'S',
      kind: 'section',
      hasChildren: false
    })
    expect(ids(targets)).toEqual(['B', 'C', null])
    expect(targets.at(-1)).toEqual({ label: 'Módulo (nível raiz)', parentId: null, kind: 'root' })
  })
  it('item que não está na árvore não tem destino', () => {
    expect(moveTargets(tree, { type: 'lesson', id: 'nope' })).toEqual([])
  })
})
