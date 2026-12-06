import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listSourceFiles } from './import-graph'

const ROOT = resolve(__dirname, '../..')
const SHARED_TYPES = 'src/shared/types.ts'

// Comentários não contam como uso.
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')

/**
 * Tipos e interfaces exportados por shared/types.ts que nenhum consumidor usa. Consumidores:
 * o renderer, o preload, shared/api.ts e o próprio shared/types.ts sem a declaração do tipo
 * (da linha `export` até a próxima declaração exportada), para um tipo recursivo não contar
 * como uso de si mesmo.
 */
/** S2: o código cita `accessHash` fora de comentários. */
export const mentionsAccessHash = (source: string): boolean =>
  /\baccessHash\b/.test(stripComments(source))

export function unusedSharedTypes(sharedSource: string, consumers: string[]): string[] {
  const shared = stripComments(sharedSource)
  const sources = consumers.map(stripComments)
  const declarations = [...shared.matchAll(/^export (?:type|interface) (\w+)/gm)]
  return declarations
    .filter((match, i) => {
      const name = match[1]
      const end = declarations[i + 1]?.index ?? shared.length
      const rest = shared.slice(0, match.index) + shared.slice(end)
      const word = new RegExp(`\\b${name}\\b`)
      return !word.test(rest) && !sources.some((source) => word.test(source))
    })
    .map((match) => match[1])
}

describe('shared/types.ts só com os DTOs do renderer', () => {
  it('S1: todo tipo exportado é usado pelo renderer, pelo preload ou por shared/api.ts', () => {
    const consumers = listSourceFiles(ROOT)
      .filter((abs) => {
        const file = relative(ROOT, abs).split('\\').join('/')
        return (
          file.startsWith('src/renderer/') ||
          file.startsWith('src/preload/') ||
          file === 'src/shared/api.ts'
        )
      })
      .map((abs) => readFileSync(abs, 'utf8'))
    const shared = readFileSync(resolve(ROOT, SHARED_TYPES), 'utf8')
    expect(unusedSharedTypes(shared, consumers)).toEqual([])
  })

  it('S2: accessHash não aparece em shared, renderer nem preload', () => {
    const offenders = listSourceFiles(ROOT)
      .map((abs) => ({ abs, file: relative(ROOT, abs).split('\\').join('/') }))
      .filter(({ file }) => /^src\/(shared|renderer|preload)\//.test(file))
      .filter(({ abs }) => mentionsAccessHash(readFileSync(abs, 'utf8')))
      .map(({ file }) => file)
    expect(offenders).toEqual([])
  })

  it('mentionsAccessHash ignora comentários', () => {
    expect(mentionsAccessHash('type P = { accessHash: string }')).toBe(true)
    expect(mentionsAccessHash('// sem accessHash aqui\nconst x = 1')).toBe(false)
  })

  describe('unusedSharedTypes (casos sintéticos)', () => {
    it('lista um tipo só declarado', () => {
      expect(unusedSharedTypes('export type A = { x: number }', [])).toEqual(['A'])
    })

    it('lista um tipo recursivo de várias linhas que ninguém usa', () => {
      expect(unusedSharedTypes('export type T = {\n  children: T[]\n}', [])).toEqual(['T'])
    })

    it('não conta uma menção em comentário como uso', () => {
      expect(unusedSharedTypes('export type U = number', ['// U is gone'])).toEqual(['U'])
      expect(unusedSharedTypes('export type U = number', ['/* U */ const x = 1'])).toEqual(['U'])
    })

    it('também enxerga interfaces', () => {
      expect(unusedSharedTypes('export interface V {\n  x: number\n}', [])).toEqual(['V'])
    })

    it('aceita um tipo usado por outro tipo exportado ou por um consumidor', () => {
      const shared = 'export type A = { x: number }\nexport type B = { a: A }'
      expect(unusedSharedTypes(shared, ['const b: B = f()'])).toEqual([])
    })
  })
})
