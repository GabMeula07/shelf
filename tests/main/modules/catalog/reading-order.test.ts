import { describe, expect, it } from 'vitest'
import { readingOrder } from '../../../../src/main/modules/catalog'
import type { StructureLesson, StructureNode } from '../../../../src/main/modules/catalog'

const lesson = (id: string): StructureLesson => ({
  id,
  code: null,
  number: null,
  title: id,
  durationSec: 1
})

const node = (
  id: string,
  kind: StructureNode['kind'],
  lessons: StructureLesson[],
  children: StructureNode[] = []
): StructureNode => ({ id, kind, number: null, title: id, lessons, children })

describe('readingOrder', () => {
  it('walks modules in pre-order and puts unassigned last', () => {
    const modules = [
      node('A', 'module', [lesson('a1')], [node('A.1', 'section', [lesson('a2')])]),
      node('B', 'module', [lesson('b1')])
    ]
    expect(readingOrder({ modules, unassigned: [lesson('u1')] }).map((l) => l.id)).toEqual([
      'a1',
      'a2',
      'b1',
      'u1'
    ])
  })
})
