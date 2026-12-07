import { describe, expect, it } from 'vitest'
import { linkOptions } from '../../src/renderer/src/materials/link-targets'
import type { CourseTree, LessonView, NodeView } from '../../src/shared/types'

const lesson = (id: string, number: string | null, title: string): LessonView => ({
  id,
  code: null,
  number,
  title,
  durationSec: 1,
  status: 'not-started',
  watchedPercent: null
})

const node = (
  id: string,
  kind: 'module' | 'section',
  number: string | null,
  title: string,
  lessons: LessonView[] = [],
  children: NodeView[] = []
): NodeView => ({ id, kind, number, title, total: 0, completedCount: 0, children, lessons })

const tree = (modules: NodeView[], unassigned: LessonView[] = []): CourseTree => ({
  id: 'c1',
  title: 'Curso',
  strategy: 'guide',
  total: 0,
  completedCount: 0,
  percent: 0,
  modules,
  unassigned
})

describe('linkOptions', () => {
  it('starts with the course and walks modules, their lessons and sections in reading order', () => {
    const options = linkOptions(
      tree(
        [
          node(
            'm1',
            'module',
            '01',
            'Início',
            [lesson('l1', '1.1', 'Oi')],
            [node('s1', 'section', '01', 'Seção', [lesson('l2', '1.2', 'Tchau')])]
          )
        ],
        [lesson('l3', null, 'Solta')]
      )
    )
    expect(options.map((o) => [o.key, o.label, o.depth])).toEqual([
      ['course:c1', 'Materiais do curso', 0],
      ['node:m1', '01 Início', 0],
      ['lesson:l1', '1.1 Oi', 1],
      ['node:s1', '01 Seção', 1],
      ['lesson:l2', '1.2 Tchau', 2],
      ['lesson:l3', 'Solta', 0]
    ])
    expect(options[2]).toMatchObject({ kind: 'lesson', id: 'l1' })
  })

  it('has only the course for an empty tree', () => {
    expect(linkOptions(tree([])).map((o) => o.key)).toEqual(['course:c1'])
  })
})
