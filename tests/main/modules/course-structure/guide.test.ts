import { describe, expect, it } from 'vitest'
import { findGuideMessages, parseGuide } from '../../../../src/main/modules/course-structure/guide'
import {
  CAP_F001,
  GUIDE_EXEMPLO,
  GUIDE_PARTE_A,
  GUIDE_PARTE_B,
  textMsg,
  video
} from '../../../fixtures/messages'

describe('parseGuide', () => {
  it('builds the tree from the example guide', () => {
    const { roots, materialCodes } = parseGuide([GUIDE_EXEMPLO])
    expect(roots.map((r) => r.number)).toEqual(['01', '02', null])
    expect(roots[2].title).toBe('Cursos Adicionais')
    expect(roots[1].children).toHaveLength(2)
    expect(roots[1].children[1]).toMatchObject({
      number: '02',
      title: 'Criando Programas com Python',
      lessonCodes: ['F009', 'F010', 'F011']
    })
    expect(materialCodes).toEqual(['Doc001'])
    expect(roots[2].children[0].children[0]).toMatchObject({
      level: 3,
      lessonCodes: ['F040', 'F041', 'F042']
    })
  })

  it('continues the open section in the next message', () => {
    const { roots } = parseGuide([GUIDE_PARTE_A, GUIDE_PARTE_B])
    expect(roots.map((r) => r.number)).toEqual(['05', '06', '07'])
    const advancing = roots[1].children[1]
    expect(advancing).toMatchObject({ number: '02', title: 'Avançando com O.O' })
    expect(advancing.lessonCodes).toContain('F270')
    expect(roots[2].children[0]).toMatchObject({
      number: '02',
      title: 'Fundamentos',
      lessonCodes: ['F297']
    })
  })

  it('ignores lesson codes when no node is open', () => {
    expect(parseGuide(['#F001 #F002']).roots).toEqual([])
  })
})

describe('findGuideMessages', () => {
  it('keeps only guide messages, ordered by id', () => {
    const found = findGuideMessages([
      textMsg(4, GUIDE_PARTE_B),
      textMsg(2, 'Aviso #F001'),
      video(3, CAP_F001),
      textMsg(1, GUIDE_PARTE_A)
    ])
    expect(found.map((m) => m.id)).toEqual([1, 4])
  })
})

describe('findGuideMessages continuations', () => {
  const ids = (...texts: string[]): number[] =>
    findGuideMessages(texts.map((text, i) => textMsg(i + 1, text))).map((m) => m.id)

  it('includes short continuations after the guide is established', () => {
    expect(
      ids(GUIDE_PARTE_A, '== 02 Fundamentos\n#F297', '#F298 #F299\n\n#Doc002', 'Aviso #F001')
    ).toEqual([1, 2, 3])
    expect(ids(GUIDE_PARTE_A, 'Novidades\n= 08 Extra\n#F300')).toEqual([1, 2])
  })

  it('ignores short messages sent before the guide, or with media', () => {
    expect(ids('== 02 Fundamentos\n#F297', GUIDE_PARTE_A)).toEqual([2])
    const found = findGuideMessages([textMsg(1, GUIDE_PARTE_A), video(2, '= x\n#F001')])
    expect(found.map((m) => m.id)).toEqual([1])
  })

  it('includes nothing when no guide is established', () => {
    expect(ids('== 02 Fundamentos\n#F297', '#F298')).toEqual([])
  })

  it('requires a lesson tag in a continuation', () => {
    expect(ids(GUIDE_PARTE_A, '= 08 Sem aulas', '#Doc003')).toEqual([1])
  })
})
