import { describe, expect, it } from 'vitest'
import { nextLesson, sectionOf } from '../../src/renderer/src/course-view'
import type { CourseTree, LessonStatus, LessonView, NodeView } from '../../src/shared/types'

const lesson = (id: string, status: LessonStatus): LessonView => ({
  id,
  code: null,
  number: null,
  title: id,
  durationSec: 60,
  status,
  watchedPercent: status === 'in-progress' ? 40 : null
})
const node = (id: string, lessons: LessonView[], children: NodeView[] = []): NodeView => ({
  id,
  kind: 'module',
  number: null,
  title: id,
  total: lessons.length,
  completedCount: 0,
  children,
  lessons
})
const tree = (modules: NodeView[], unassigned: LessonView[] = []): CourseTree => ({
  id: 'c',
  title: 'c',
  strategy: 'guide',
  total: 0,
  completedCount: 0,
  percent: 0,
  modules,
  unassigned
})

describe('nextLesson', () => {
  it('prefere a aula em andamento', () => {
    const t = tree([
      node('m', [lesson('a', 'completed'), lesson('b', 'not-started'), lesson('c', 'in-progress')])
    ])
    expect(nextLesson(t)?.id).toBe('c')
  })
  it('sem aula em andamento, pega a primeira não iniciada na ordem de leitura', () => {
    const t = tree(
      [node('m', [lesson('a', 'completed')], [node('s', [lesson('b', 'not-started')])])],
      [lesson('z', 'not-started')]
    )
    expect(nextLesson(t)?.id).toBe('b')
  })
  it('considera as aulas sem módulo depois dos módulos', () => {
    expect(
      nextLesson(tree([node('m', [lesson('a', 'completed')])], [lesson('z', 'not-started')]))?.id
    ).toBe('z')
  })
  it('devolve null quando tudo está concluído ou o curso está vazio', () => {
    expect(nextLesson(tree([node('m', [lesson('a', 'completed')])]))).toBeNull()
    expect(nextLesson(tree([]))).toBeNull()
  })
})

describe('sectionOf', () => {
  it('devolve o nó que contém a aula, módulo ou seção', () => {
    const t = tree([
      node(
        'm',
        [lesson('a', 'completed')],
        [node('s', [lesson('b', 'not-started'), lesson('c', 'not-started')])]
      )
    ])
    expect(sectionOf(t, 'c')?.lessons.map((l) => l.id)).toEqual(['b', 'c'])
    expect(sectionOf(t, 'a')?.title).toBe('m')
  })
  it('usa "Sem módulo" para as aulas sem módulo', () => {
    const t = tree([], [lesson('z', 'not-started')])
    expect(sectionOf(t, 'z')).toEqual({
      title: 'Sem módulo',
      lessons: [lesson('z', 'not-started')]
    })
  })
  it('devolve null para aula desconhecida', () => {
    expect(sectionOf(tree([node('m', [lesson('a', 'completed')])]), 'x')).toBeNull()
  })
})
