import { describe, expect, it } from 'vitest'
import {
  dropIndex,
  pickZone,
  toCommand,
  zoneAccepts,
  type Dragged,
  type Rect,
  type Zone
} from '../../src/renderer/src/organize/drop'

const rect = (left: number, top: number, right: number, bottom: number): Rect => ({
  left,
  top,
  right,
  bottom
})

describe('dropIndex', () => {
  const rows = [rect(0, 0, 100, 40), rect(0, 40, 100, 80), rect(0, 80, 100, 120)]
  it('vai para o começo com o ponteiro acima de tudo', () => {
    expect(dropIndex(rows, -10)).toBe(0)
  })
  it('conta pelo ponto médio de cada irmão', () => {
    expect(dropIndex(rows, 19)).toBe(0)
    expect(dropIndex(rows, 21)).toBe(1)
    expect(dropIndex(rows, 61)).toBe(2)
  })
  it('vai para o fim com o ponteiro abaixo de tudo', () => {
    expect(dropIndex(rows, 500)).toBe(3)
  })
  it('numa lista vazia dá 0', () => {
    expect(dropIndex([], 10)).toBe(0)
  })
})

const lesson: Dragged = { type: 'lesson', id: 'l1' }
const emptyModule: Dragged = { type: 'node', id: 'm1', kind: 'module', hasChildren: false }
const fullModule: Dragged = { type: 'node', id: 'm2', kind: 'module', hasChildren: true }
const section: Dragged = { type: 'node', id: 's1', kind: 'section', hasChildren: false }

const lessonsOfSection: Zone = {
  parentId: 's9',
  holds: 'lessons',
  parentKind: 'section',
  rect: rect(0, 0, 100, 100)
}
const sectionsOfModule: Zone = {
  parentId: 'm9',
  holds: 'nodes',
  parentKind: 'module',
  rect: rect(0, 0, 100, 100)
}
const rootModules: Zone = {
  parentId: null,
  holds: 'nodes',
  parentKind: 'root',
  rect: rect(0, 0, 200, 400)
}
const unassigned: Zone = {
  parentId: null,
  holds: 'lessons',
  parentKind: 'root',
  rect: rect(0, 300, 200, 400)
}

describe('zoneAccepts', () => {
  it('aula só entra em zona de aulas', () => {
    expect(zoneAccepts(lessonsOfSection, lesson)).toBe(true)
    expect(zoneAccepts(unassigned, lesson)).toBe(true)
    expect(zoneAccepts(sectionsOfModule, lesson)).toBe(false)
    expect(zoneAccepts(rootModules, lesson)).toBe(false)
  })
  it('nó só entra em zona de nós', () => {
    expect(zoneAccepts(lessonsOfSection, section)).toBe(false)
    expect(zoneAccepts(rootModules, section)).toBe(true)
    expect(zoneAccepts(rootModules, fullModule)).toBe(true)
  })
  it('módulo vazio vira seção, mas módulo com seções não cabe dentro de outro', () => {
    expect(zoneAccepts(sectionsOfModule, emptyModule)).toBe(true)
    expect(zoneAccepts(sectionsOfModule, fullModule)).toBe(false)
    expect(zoneAccepts(sectionsOfModule, section)).toBe(true)
  })
  it('um nó não entra na lista de filhos dele mesmo', () => {
    expect(zoneAccepts({ ...sectionsOfModule, parentId: 'm1' }, emptyModule)).toBe(false)
  })
})

describe('pickZone', () => {
  it('escolhe a menor zona que contém o ponto e aceita o item', () => {
    const zones = [rootModules, sectionsOfModule]
    expect(pickZone(zones, section, 50, 50)).toBe(sectionsOfModule)
    expect(pickZone(zones, section, 150, 250)).toBe(rootModules)
  })
  it('ignora zonas que não aceitam o item', () => {
    expect(pickZone([sectionsOfModule, lessonsOfSection], lesson, 50, 50)).toBe(lessonsOfSection)
  })
  it('devolve null com o ponto fora de tudo', () => {
    expect(pickZone([sectionsOfModule], section, 999, 999)).toBeNull()
  })
})

describe('toCommand', () => {
  it('aula vira moveLesson no pai da zona', () => {
    expect(toCommand(lesson, lessonsOfSection, 2)).toEqual({
      op: 'moveLesson',
      id: 'l1',
      nodeId: 's9',
      position: 2
    })
    expect(toCommand(lesson, unassigned, 0)).toEqual({
      op: 'moveLesson',
      id: 'l1',
      nodeId: null,
      position: 0
    })
  })
  it('nó vira moveNode no pai da zona', () => {
    expect(toCommand(section, rootModules, 1)).toEqual({
      op: 'moveNode',
      id: 's1',
      parentId: null,
      position: 1
    })
  })
})
