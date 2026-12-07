import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { relative } from 'node:path'
import {
  collectImports,
  collectUnresolved,
  listSourceFiles,
  unitOf,
  type Edge
} from './import-graph'

// Dependências permitidas entre módulos (do roadmap).
const ALLOWED_MODULE_DEPS: Record<string, string[]> = {
  'course-structure': [],
  catalog: [],
  learning: ['catalog'],
  telegram: ['identity'],
  identity: [],
  import: ['telegram', 'course-structure', 'catalog'],
  playback: ['telegram', 'catalog'],
  materials: ['telegram', 'catalog', 'course-structure']
}

// Catraca: só se removem entradas daqui, nunca se adicionam.
const KNOWN_VIOLATIONS: string[] = []

const key = (e: Edge): string => `${e.from} -> ${e.to}`

export function staleViolations(edges: Edge[], known: string[]): string[] {
  const present = new Set(edges.map(key))
  return known.filter((k) => !present.has(k))
}

const ROOT = resolve(__dirname, '../..')
const edges = collectImports(ROOT)

// Só a raiz de composição e o roteador do IPC ligam vários módulos.
const COMPOSERS = ['src/main/index.ts', 'src/main/ipc.ts']

// Em src/main, fora de modules/ e platform/, só estes arquivos existem.
const MAIN_ROOT_FILES = ['src/main/index.ts', 'src/main/ipc.ts', 'src/main/ipc-errors.ts']

/** Arquivos fora de módulos (legacy) com arestas para dois ou mais módulos distintos. */
export function multiModuleImporters(all: Edge[]): string[] {
  const targets = new Map<string, Set<string>>()
  for (const e of all) {
    const to = unitOf(e.to)
    if (unitOf(e.from) !== 'legacy' || !to.startsWith('module:')) continue
    if (!targets.has(e.from)) targets.set(e.from, new Set())
    targets.get(e.from)?.add(to)
  }
  return [...targets].filter(([, mods]) => mods.size > 1).map(([file]) => file)
}

const moduleName = (unit: string): string => unit.slice('module:'.length)

// Predicados puros de cada regra: true quando a aresta viola.
export const isR1 = (e: Edge): boolean => unitOf(e.from) === 'shared' && unitOf(e.to) !== 'shared'

export const isR2 = (e: Edge): boolean =>
  unitOf(e.from) === 'renderer' && !['renderer', 'shared'].includes(unitOf(e.to))

export const isR3 = (e: Edge): boolean => {
  const to = unitOf(e.to)
  return (
    to.startsWith('module:') &&
    unitOf(e.from) !== to &&
    e.to !== `src/main/modules/${moduleName(to)}/index.ts`
  )
}

export const isR4 = (e: Edge): boolean =>
  unitOf(e.from) === 'platform' && !['platform', 'shared'].includes(unitOf(e.to))

export const isR5 = (e: Edge): boolean => {
  const from = unitOf(e.from)
  const to = unitOf(e.to)
  if (!from.startsWith('module:') || !to.startsWith('module:') || from === to) return false
  return !(ALLOWED_MODULE_DEPS[moduleName(from)] ?? []).includes(moduleName(to))
}

export const isR6 = (e: Edge): boolean =>
  unitOf(e.from).startsWith('module:') && ['legacy', 'renderer', 'preload'].includes(unitOf(e.to))

export const isR8 = (e: Edge): boolean =>
  unitOf(e.from) === 'preload' && !['preload', 'shared'].includes(unitOf(e.to))

function violations(isViolation: (e: Edge) => boolean): string[] {
  return edges
    .filter(isViolation)
    .map(key)
    .filter((k) => !KNOWN_VIOLATIONS.includes(k))
}

describe('fronteiras entre módulos', () => {
  it('todo import relativo resolve para um arquivo', () => {
    expect(collectUnresolved(ROOT)).toEqual([])
  })

  it('R1: shared só importa shared', () => {
    expect(violations(isR1)).toEqual([])
  })

  it('R2: renderer só importa renderer ou shared', () => {
    expect(violations(isR2)).toEqual([])
  })

  it('R3: acesso a um módulo de fora passa só pelo index.ts dele', () => {
    expect(violations(isR3)).toEqual([])
  })

  it('R4: platform só importa platform ou shared', () => {
    expect(violations(isR4)).toEqual([])
  })

  it('R5: dependência entre módulos precisa estar em ALLOWED_MODULE_DEPS', () => {
    expect(violations(isR5)).toEqual([])
  })

  it('R6: módulos não importam legacy, renderer nem preload', () => {
    expect(violations(isR6)).toEqual([])
  })

  it('R7: toda entrada de KNOWN_VIOLATIONS ainda ocorre', () => {
    expect(
      staleViolations(edges, KNOWN_VIOLATIONS).map((k) => `remova de KNOWN_VIOLATIONS: ${k}`)
    ).toEqual([])
  })

  it('R8: preload só importa preload ou shared', () => {
    expect(violations(isR8)).toEqual([])
  })

  it('R9: só index.ts e ipc.ts importam vários módulos', () => {
    expect(multiModuleImporters(edges).filter((f) => !COMPOSERS.includes(f))).toEqual([])
  })

  it('R10: em src/main, fora de modules/ e platform/, só index.ts, ipc.ts e ipc-errors.ts', () => {
    const stray = listSourceFiles(ROOT)
      .map((abs) => relative(ROOT, abs).split('\\').join('/'))
      .filter((file) => file.startsWith('src/main/') && unitOf(file) === 'legacy')
      .filter((file) => !MAIN_ROOT_FILES.includes(file))
    expect(stray).toEqual([])
  })

  it('staleViolations devolve as entradas que não ocorrem mais', () => {
    expect(
      staleViolations([{ from: 'src/a.ts', to: 'src/b.ts' }], ['src/x.ts -> src/y.ts'])
    ).toEqual(['src/x.ts -> src/y.ts'])
  })

  describe('predicados das regras (arestas sintéticas)', () => {
    const edge = (from: string, to: string): Edge => ({ from, to })
    const m = (name: string, file: string): string => `src/main/modules/${name}/${file}`

    it('R1', () => {
      expect(isR1(edge('src/shared/a.ts', 'src/main/ipc.ts'))).toBe(true)
      expect(isR1(edge('src/shared/a.ts', 'src/shared/b.ts'))).toBe(false)
    })

    it('R2', () => {
      expect(isR2(edge('src/renderer/src/A.tsx', 'src/main/ipc.ts'))).toBe(true)
      expect(isR2(edge('src/renderer/src/A.tsx', 'src/shared/b.ts'))).toBe(false)
    })

    it('R3', () => {
      expect(isR3(edge('src/main/ipc.ts', m('catalog', 'repo.ts')))).toBe(true)
      expect(isR3(edge('src/main/ipc.ts', m('catalog', 'index.ts')))).toBe(false)
      expect(isR3(edge(m('catalog', 'a.ts'), m('catalog', 'repo.ts')))).toBe(false)
    })

    it('R4', () => {
      expect(isR4(edge('src/main/platform/p.ts', 'src/main/ipc.ts'))).toBe(true)
      expect(isR4(edge('src/main/platform/p.ts', 'src/shared/b.ts'))).toBe(false)
    })

    it('R5', () => {
      expect(isR5(edge(m('catalog', 'a.ts'), m('learning', 'index.ts')))).toBe(true)
      expect(isR5(edge(m('learning', 'a.ts'), m('catalog', 'index.ts')))).toBe(false)
    })

    it('R6', () => {
      expect(isR6(edge(m('catalog', 'a.ts'), 'src/main/ipc.ts'))).toBe(true)
      expect(isR6(edge(m('catalog', 'a.ts'), 'src/shared/b.ts'))).toBe(false)
    })

    it('R9', () => {
      expect(
        multiModuleImporters([
          edge('src/main/x.ts', m('catalog', 'index.ts')),
          edge('src/main/x.ts', m('learning', 'index.ts'))
        ])
      ).toEqual(['src/main/x.ts'])
      expect(
        multiModuleImporters([
          edge('src/main/x.ts', m('catalog', 'index.ts')),
          edge('src/main/x.ts', m('catalog', 'types.ts'))
        ])
      ).toEqual([])
      expect(
        multiModuleImporters([
          edge(m('import', 'a.ts'), m('catalog', 'index.ts')),
          edge(m('import', 'a.ts'), m('telegram', 'index.ts'))
        ])
      ).toEqual([])
    })

    it('R8', () => {
      expect(isR8(edge('src/preload/index.ts', 'src/main/ipc.ts'))).toBe(true)
      expect(isR8(edge('src/preload/index.ts', 'src/shared/api.ts'))).toBe(false)
    })
  })
})
