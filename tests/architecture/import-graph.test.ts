import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { collectImports, unitOf, type Edge } from './import-graph'

const byTo = (a: Edge, b: Edge): number => a.to.localeCompare(b.to)

describe('import-graph', () => {
  let dir: string

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'import-graph-'))
    mkdirSync(join(dir, 'src', 'd'), { recursive: true })
    writeFileSync(
      join(dir, 'src', 'a.ts'),
      [
        "import type {\n  X\n} from './b'",
        "export * from './c'",
        "const m = import('./d')",
        "import icon from '../res/i.png?asset'",
        "import { y } from 'vitest'"
      ].join('\n')
    )
    writeFileSync(join(dir, 'src', 'b.ts'), 'export type X = number\n')
    writeFileSync(join(dir, 'src', 'c.tsx'), 'export const c = 1\n')
    writeFileSync(join(dir, 'src', 'd', 'index.ts'), 'export const d = 1\n')
  })

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('resolve import type multilinha, export from, import() e pasta com index', () => {
    expect(collectImports(dir).sort(byTo)).toEqual([
      { from: 'src/a.ts', to: 'src/b.ts' },
      { from: 'src/a.ts', to: 'src/c.tsx' },
      { from: 'src/a.ts', to: 'src/d/index.ts' }
    ])
  })

  it('classifica arquivos em unidades', () => {
    expect(unitOf('src/shared/api.ts')).toBe('shared')
    expect(unitOf('src/main/modules/telegram/gateway.ts')).toBe('module:telegram')
    expect(unitOf('src/main/platform/paths.ts')).toBe('platform')
    expect(unitOf('src/main/ipc.ts')).toBe('legacy')
    expect(unitOf('src/renderer/src/App.tsx')).toBe('renderer')
  })
})
