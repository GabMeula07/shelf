import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectImports, unitOf, type Edge } from './import-graph'

// Dependências permitidas entre módulos (do roadmap).
const ALLOWED_MODULE_DEPS: Record<string, string[]> = {
  'course-structure': [],
  catalog: [],
  learning: ['catalog'],
  telegram: ['identity'],
  identity: [],
  import: ['telegram', 'course-structure', 'catalog'],
  playback: ['telegram', 'catalog']
}

// Catraca: só se removem entradas daqui, nunca se adicionam.
const KNOWN_VIOLATIONS: string[] = ['src/shared/api.ts -> src/main/modules/telegram/index.ts']

const key = (e: Edge): string => `${e.from} -> ${e.to}`

export function staleViolations(edges: Edge[], known: string[]): string[] {
  const present = new Set(edges.map(key))
  return known.filter((k) => !present.has(k))
}

const edges = collectImports(resolve(__dirname, '../..'))

function violations(isViolation: (e: Edge) => boolean): string[] {
  return edges
    .filter(isViolation)
    .map(key)
    .filter((k) => !KNOWN_VIOLATIONS.includes(k))
}

const moduleName = (unit: string): string => unit.slice('module:'.length)

describe('fronteiras entre módulos', () => {
  it('R1: shared só importa shared', () => {
    expect(violations((e) => unitOf(e.from) === 'shared' && unitOf(e.to) !== 'shared')).toEqual([])
  })

  it('R2: renderer só importa renderer ou shared', () => {
    expect(
      violations(
        (e) => unitOf(e.from) === 'renderer' && !['renderer', 'shared'].includes(unitOf(e.to))
      )
    ).toEqual([])
  })

  it('R3: acesso a um módulo de fora passa só pelo index.ts dele', () => {
    expect(
      violations((e) => {
        const to = unitOf(e.to)
        return (
          to.startsWith('module:') &&
          unitOf(e.from) !== to &&
          e.to !== `src/main/modules/${moduleName(to)}/index.ts`
        )
      })
    ).toEqual([])
  })

  it('R4: platform só importa platform ou shared', () => {
    expect(
      violations(
        (e) => unitOf(e.from) === 'platform' && !['platform', 'shared'].includes(unitOf(e.to))
      )
    ).toEqual([])
  })

  it('R5: dependência entre módulos precisa estar em ALLOWED_MODULE_DEPS', () => {
    expect(
      violations((e) => {
        const from = unitOf(e.from)
        const to = unitOf(e.to)
        if (!from.startsWith('module:') || !to.startsWith('module:') || from === to) return false
        return !(ALLOWED_MODULE_DEPS[moduleName(from)] ?? []).includes(moduleName(to))
      })
    ).toEqual([])
  })

  it('R6: módulos não importam legacy, renderer nem preload', () => {
    expect(
      violations(
        (e) =>
          unitOf(e.from).startsWith('module:') &&
          ['legacy', 'renderer', 'preload'].includes(unitOf(e.to))
      )
    ).toEqual([])
  })

  it('R7: toda entrada de KNOWN_VIOLATIONS ainda ocorre', () => {
    expect(
      staleViolations(edges, KNOWN_VIOLATIONS).map((k) => `remova de KNOWN_VIOLATIONS: ${k}`)
    ).toEqual([])
  })

  it('staleViolations devolve as entradas que não ocorrem mais', () => {
    expect(
      staleViolations([{ from: 'src/a.ts', to: 'src/b.ts' }], ['src/x.ts -> src/y.ts'])
    ).toEqual(['src/x.ts -> src/y.ts'])
  })
})
