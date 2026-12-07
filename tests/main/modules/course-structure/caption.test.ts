import { describe, expect, it } from 'vitest'
import { parseCaption } from '../../../../src/main/modules/course-structure/caption'
import {
  normalizeTitle,
  sameNode,
  sameNumber,
  splitNumber
} from '../../../../src/main/modules/course-structure/normalize'
import { CAP_F001, CAP_F058, CAP_BONUS_F002 } from '../../../fixtures/messages'

const F001 = {
  code: 'F001',
  number: '1.1',
  title: 'Apresentação',
  path: [{ level: 1, number: '01', title: 'Introdução à Programação - Comece por aqui' }]
}

describe('parseCaption', () => {
  it('parses a simple caption', () => {
    expect(parseCaption(CAP_F001)).toEqual(F001)
  })

  it('parses a nested path', () => {
    expect(parseCaption(CAP_F058)).toEqual({
      code: 'F058',
      number: '4.1',
      title: 'Gerando texto com Python',
      path: [
        { level: 1, number: null, title: 'Cursos Adicionais' },
        { level: 2, number: '02', title: 'Como usar bibliotecas e ferramentas' },
        {
          level: 3,
          number: '01',
          title: 'Bibliotecas alternativas - das mais simples às mais usadas'
        },
        { level: 4, number: '4', title: 'Utilizando as bibliotecas pagas' }
      ]
    })
  })

  it('parses a lesson without number', () => {
    expect(parseCaption(CAP_BONUS_F002)).toEqual({
      code: 'F002',
      number: null,
      title: 'Aula 01',
      path: [
        { level: 1, number: '01', title: 'Bônus Iniciantes' },
        { level: 2, number: '01', title: 'Subindo de nível' }
      ]
    })
  })

  it('tolerates CRLF and a dirty author suffix', () => {
    const dirty = CAP_F001.replace(/\n/g, '\r\n').replace(
      /\s*- By @autor_exemplo 💝/,
      '  -  By  @x 🔥'
    )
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
        { number: '02', title: 'Criando Programas com Python' },
        { number: '2', title: 'criando programas com python' }
      )
    ).toBe(true)
  })

  it('rejects different numbers', () => {
    expect(sameNode({ number: '01', title: 'A' }, { number: '02', title: 'A' })).toBe(false)
  })

  it('accepts a contained title only when both are numbered', () => {
    const long = 'Programas com Python'
    expect(sameNode({ number: '1', title: 'Programas' }, { number: '1', title: long })).toBe(true)
    expect(sameNode({ number: null, title: 'Programas' }, { number: '1', title: long })).toBe(false)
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

describe('sameNumber', () => {
  it('ignora zeros à esquerda em cada parte', () => {
    expect(sameNumber('04.02', '4.2')).toBe(true)
    expect(sameNumber('4.2', '4.2')).toBe(true)
  })

  it('não confunde números de tamanhos diferentes', () => {
    expect(sameNumber('4.2', '4.20')).toBe(false)
    expect(sameNumber('1', '1.0')).toBe(false)
  })
})
