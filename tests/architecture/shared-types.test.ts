import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listSourceFiles } from './import-graph'

const ROOT = resolve(__dirname, '../..')
const SHARED_TYPES = 'src/shared/types.ts'

/**
 * Tipos exportados por shared/types.ts que nenhum consumidor usa. Consumidores: o renderer,
 * o preload, shared/api.ts e o próprio shared/types.ts sem a linha que declara o tipo.
 */
export function unusedSharedTypes(sharedSource: string, consumers: string[]): string[] {
  const names = [...sharedSource.matchAll(/^export type (\w+)/gm)].map((m) => m[1])
  return names.filter((name) => {
    const word = new RegExp(`\\b${name}\\b`)
    const declaration = new RegExp(`^export type ${name}\\b.*$`, 'm')
    const rest = sharedSource.replace(declaration, '')
    return !word.test(rest) && !consumers.some((source) => word.test(source))
  })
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

  describe('unusedSharedTypes (casos sintéticos)', () => {
    it('lista um tipo só declarado', () => {
      expect(unusedSharedTypes('export type A = { x: number }', [])).toEqual(['A'])
    })

    it('aceita um tipo usado por outro tipo exportado ou por um consumidor', () => {
      const shared = 'export type A = { x: number }\nexport type B = { a: A }'
      expect(unusedSharedTypes(shared, ['const b: B = f()'])).toEqual([])
    })
  })
})
