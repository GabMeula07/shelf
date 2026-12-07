import { describe, expect, it } from 'vitest'
import type {
  CourseStructure,
  StructureLesson,
  StructureNode
} from '../../../../src/main/modules/catalog'
import { linkFile } from '../../../../src/main/modules/materials/link-rules'

const lesson = (id: string, number: string): StructureLesson => ({
  id,
  code: null,
  number,
  title: `Aula ${number}`,
  durationSec: 1
})

const node = (
  id: string,
  kind: 'module' | 'section',
  number: string,
  title: string,
  lessons: StructureLesson[] = [],
  children: StructureNode[] = []
): StructureNode => ({ id, kind, number, title, lessons, children })

const structure: CourseStructure = {
  id: 'curso',
  title: 'Curso',
  strategy: 'guide',
  speed: 1,
  modules: [
    node('m1', 'module', '01', 'Comece por aqui', [lesson('l11', '1.1')]),
    node(
      'm2',
      'module',
      '02',
      'Ferramentas',
      [],
      [node('s3', 'section', '03', 'MCPs na prática', [lesson('l41', '4.1'), lesson('l42', '4.2')])]
    ),
    node('mA', 'module', '10', 'Módulo A', [lesson('lA', '5.1')]),
    node('mB', 'module', '11', 'Módulo B', [lesson('lB', '5.1')])
  ],
  unassigned: []
}

const lesson42 = { kind: 'lesson', id: 'l42' }
const course = { kind: 'course', id: 'curso' }

describe('linkFile', () => {
  it('links a file whose name starts with the lesson number', () => {
    expect(linkFile('4.2 - MCPs.pdf', structure)).toEqual(lesson42)
  })

  it('uses the folders to narrow the lesson search', () => {
    expect(linkFile('Ferramentas/MCPs na prática/4.2 - MCPs.pdf', structure)).toEqual(lesson42)
  })

  it('ignores leading zeros in the file number', () => {
    expect(linkFile('04.02 - MCPs.pdf', structure)).toEqual(lesson42)
  })

  it('falls to the course when no lesson has that number', () => {
    expect(linkFile('3.2 Part1.png', structure)).toEqual(course)
  })

  it('does not guess between two lessons with the same number', () => {
    expect(linkFile('5.1 - x.pdf', structure)).toEqual(course)
    expect(linkFile('Módulo A/5.1 - x.pdf', structure)).toEqual({ kind: 'lesson', id: 'lA' })
    expect(linkFile('Módulo B/5.1 - x.pdf', structure)).toEqual({ kind: 'lesson', id: 'lB' })
  })

  it('links to the deepest folder that matches a section', () => {
    expect(linkFile('03 - MCPs na prática/exercicios.zip', structure)).toEqual({
      kind: 'node',
      id: 's3'
    })
    expect(linkFile('Ferramentas/03 - mcps na pratica/x/y.txt', structure)).toEqual({
      kind: 'node',
      id: 's3'
    })
  })

  it('links to a module when only the module folder matches', () => {
    expect(linkFile('02 - Ferramentas/leia-me.txt', structure)).toEqual({ kind: 'node', id: 'm2' })
  })

  it('falls to the course when nothing matches', () => {
    expect(linkFile('qualquer/coisa.pdf', structure)).toEqual(course)
    expect(linkFile('Aula 1.pdf', structure)).toEqual(course)
  })

  it('skips folders that match nothing and still finds the lesson', () => {
    expect(linkFile('Cursos Adicionais/4.2 - x.pdf', structure)).toEqual(lesson42)
  })

  it('does not take a file extension for a lesson number', () => {
    expect(linkFile('4.2.pdf', structure)).toEqual(lesson42)
    expect(linkFile('4.2', structure)).toEqual(lesson42)
  })
})
