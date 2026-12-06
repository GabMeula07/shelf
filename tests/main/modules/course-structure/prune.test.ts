import { describe, expect, it } from 'vitest'
import { classify, pruneEmpty } from '../../../../src/main/modules/course-structure'
import type { DraftLesson, DraftNode } from '../../../../src/main/modules/course-structure/types'
import { CAP_F001, GUIDE_EXEMPLO, textMsg, video } from '../../../fixtures/messages'

const lesson: DraftLesson = {
  messageId: 1,
  code: 'F001',
  number: null,
  title: 'Aula',
  durationSec: 10,
  sizeBytes: 100,
  mimeType: 'video/mp4',
  classifiedBy: 'guide'
}

const node = (title: string, lessons: DraftLesson[], children: DraftNode[] = []): DraftNode => ({
  kind: 'module',
  number: null,
  title,
  lessons,
  children
})

const titles = (nodes: DraftNode[]): unknown[] => nodes.map((n) => [n.title, titles(n.children)])

describe('pruneEmpty', () => {
  it('drops nodes without a lesson in their subtree', () => {
    const tree = [node('A', [lesson]), node('B', []), node('C', [], [node('C1', [])])]
    expect(titles(pruneEmpty(tree))).toEqual([['A', []]])
  })

  it('keeps a node whose lessons are only in a descendant', () => {
    const tree = [node('A', [], [node('A1', [lesson]), node('A2', [])])]
    expect(titles(pruneEmpty(tree))).toEqual([['A', [['A1', []]]]])
  })

  it('does not mutate its input', () => {
    const tree = [node('A', [lesson]), node('B', []), node('C', [], [node('C1', [])])]
    pruneEmpty(tree)
    expect(titles(tree)).toEqual([
      ['A', []],
      ['B', []],
      ['C', [['C1', []]]]
    ])
  })

  it('removes the branches a guide lists without videos', () => {
    const modules = pruneEmpty(classify([textMsg(1, GUIDE_EXEMPLO), video(2, CAP_F001)]).modules)
    expect(modules).toHaveLength(1)
    expect(modules[0].title).toContain('Comece por aqui')
  })
})
