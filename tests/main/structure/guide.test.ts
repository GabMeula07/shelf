import { describe, expect, it } from 'vitest'
import { findGuideMessages, parseGuide } from '../../../src/main/structure/guide'
import {
  CAP_F001,
  GUIDE_ASIMOV,
  GUIDE_FC_A,
  GUIDE_FC_B,
  textMsg,
  video
} from '../../fixtures/messages'

describe('parseGuide', () => {
  it('builds the tree from the Asimov guide', () => {
    const { roots, materialCodes } = parseGuide([GUIDE_ASIMOV])
    expect(roots.map((r) => r.number)).toEqual(['01', '02', null])
    expect(roots[2].title).toBe('Cursos Adicionais')
    expect(roots[1].children).toHaveLength(2)
    expect(roots[1].children[1]).toMatchObject({
      number: '02',
      title: 'Criando Agentes com Agno',
      lessonCodes: ['F009', 'F010', 'F011']
    })
    expect(materialCodes).toEqual(['Doc001'])
    expect(roots[2].children[0].children[0]).toMatchObject({
      level: 3,
      lessonCodes: ['F040', 'F041', 'F042']
    })
  })

  it('continues the open section in the next message', () => {
    const { roots } = parseGuide([GUIDE_FC_A, GUIDE_FC_B])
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
      textMsg(4, GUIDE_FC_B),
      textMsg(2, 'Aviso #F001'),
      video(3, CAP_F001),
      textMsg(1, GUIDE_FC_A)
    ])
    expect(found.map((m) => m.id)).toEqual([1, 4])
  })
})
