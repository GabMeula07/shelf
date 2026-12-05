import { describe, expect, it } from 'vitest'
import { parseCaption } from '../../../../src/main/modules/course-structure/caption'
import {
  normalizeTitle,
  sameNode,
  splitNumber
} from '../../../../src/main/modules/course-structure/normalize'
import { CAP_F001, CAP_F058, CAP_FC_F002 } from '../../../fixtures/messages'

const F001 = {
  code: 'F001',
  number: '1.1',
  title: 'Apresentação',
  path: [
    { level: 1, number: '01', title: 'Formação Engenheiro de Agentes de IA - Comece por aqui' }
  ]
}

describe('parseCaption', () => {
  it('parses a simple caption', () => {
    expect(parseCaption(CAP_F001)).toEqual(F001)
  })

  it('parses a nested path', () => {
    expect(parseCaption(CAP_F058)).toEqual({
      code: 'F058',
      number: '4.1',
      title: 'Gerando texto com OpenAI e Python',
      path: [
        { level: 1, number: null, title: 'Cursos Adicionais' },
        { level: 2, number: '02', title: 'Como usar LLMs, MCPs e CursorAI' },
        {
          level: 3,
          number: '01',
          title: 'LLMs alternativas - de modelos locais aos principais provedores do mundo'
        },
        { level: 4, number: '4', title: 'Utilizando os modelos pagos GPT da OpenAI' }
      ]
    })
  })

  it('parses a lesson without number', () => {
    expect(parseCaption(CAP_FC_F002)).toEqual({
      code: 'F002',
      number: null,
      title: 'Aula 01',
      path: [
        { level: 1, number: '01', title: 'Bonus FC Juniors' },
        { level: 2, number: '01', title: 'Level up Juniors' }
      ]
    })
  })

  it('tolerates CRLF and a dirty author suffix', () => {
    const dirty = CAP_F001.replace(/\n/g, '\r\n').replace(/\s*- By @xEistibus 💝/, '  -  By  @x 🔥')
    expect(dirty).toContain('By  @x 🔥\r\n')
    expect(parseCaption(dirty)).toEqual(F001)
  })

  it('collapses double spaces in the title and path', () => {
    expect(
      parseCaption('#F001  1.1  -  Apresentação   Inicial   -By @x\n\n01  -  Formação   de  IA')
    ).toEqual({
      code: 'F001',
      number: '1.1',
      title: 'Apresentação Inicial',
      path: [{ level: 1, number: '01', title: 'Formação de IA' }]
    })
  })

  it('keeps plain text as the title', () => {
    expect(parseCaption('Aula de hoje')).toEqual({
      code: null,
      number: null,
      title: 'Aula de hoje',
      path: []
    })
  })

  it('ignores loose hashtags in the path', () => {
    expect(parseCaption(`${CAP_F001}\n#python #ia`)).toEqual(F001)
  })
})

describe('normalizeTitle', () => {
  it('lowercases, strips accents, collapses spaces and trims dashes', () => {
    expect(normalizeTitle('  – Apresentação   Inicial - ')).toBe('apresentacao inicial')
  })
})

describe('splitNumber', () => {
  it('separates the leading number', () => {
    expect(splitNumber('01 – Intro')).toEqual({ number: '01', title: 'Intro' })
    expect(splitNumber('Intro')).toEqual({ number: null, title: 'Intro' })
  })
})

describe('sameNode', () => {
  it('matches numbers as integers and normalized titles', () => {
    expect(
      sameNode(
        { number: '02', title: 'Criando Agentes com Agno' },
        { number: '2', title: 'criando agentes com agno' }
      )
    ).toBe(true)
  })

  it('rejects different numbers', () => {
    expect(sameNode({ number: '01', title: 'A' }, { number: '02', title: 'A' })).toBe(false)
  })

  it('accepts a contained title only when both are numbered', () => {
    const long = 'Agentes com Agno'
    expect(sameNode({ number: '1', title: 'Agentes' }, { number: '1', title: long })).toBe(true)
    expect(sameNode({ number: null, title: 'Agentes' }, { number: '1', title: long })).toBe(false)
    expect(sameNode({ number: null, title: long }, { number: '1', title: long })).toBe(true)
  })
})

describe('parseCaption headings', () => {
  it('reads a first line that is only a code', () => {
    expect(parseCaption('#F002')).toMatchObject({ code: 'F002', number: null, title: '' })
  })

  it('extracts the number without a code only when a hyphen follows', () => {
    expect(parseCaption('2.1 - B')).toMatchObject({ code: null, number: '2.1', title: 'B' })
    expect(parseCaption('10 dicas')).toMatchObject({ code: null, number: null, title: '10 dicas' })
  })
})
