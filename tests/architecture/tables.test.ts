import { readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listSourceFiles, unitOf, type Unit } from './import-graph'

const ROOT = resolve(__dirname, '../..')

// Cada tabela do SQLite pertence a exatamente uma unidade.
const TABLE_OWNERS: Record<string, Unit> = {
  courses: 'module:catalog',
  nodes: 'module:catalog',
  lessons: 'module:catalog',
  materials: 'module:catalog',
  progress: 'module:learning',
  cache_entries: 'module:playback',
  settings: 'platform'
}

// Catraca: só se removem entradas daqui, nunca se adicionam.
const KNOWN_TABLE_VIOLATIONS: string[] = [
  'src/main/db/library-store.ts -> cache_entries',
  'src/main/db/library-store.ts -> courses',
  'src/main/db/library-store.ts -> lessons',
  'src/main/db/library-store.ts -> materials',
  'src/main/db/library-store.ts -> nodes',
  'src/main/db/library-store.ts -> progress',
  'src/main/db/library-store.ts -> settings'
]

// Arquivos de migração podem citar qualquer tabela (o caminho antigo e o novo).
const MIGRATION_FILES = ['src/main/platform/db/migrations.ts', 'src/main/db/migrations.ts']

const OLD_MIGRATIONS = 'src/main/db/migrations.ts'

export function tableRefs(source: string): string[] {
  const names = [...source.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+([a-z_]+)/gi)].map((m) =>
    m[1].toLowerCase()
  )
  return [...new Set(names)]
}

export type TableRef = { file: string; table: string }

const isOwned = (table: string): boolean => Object.hasOwn(TABLE_OWNERS, table)

// T1: true quando o arquivo referencia tabela de outra unidade.
export const isT1 = (r: TableRef): boolean =>
  r.file.startsWith('src/main/') &&
  r.file.endsWith('.ts') &&
  !MIGRATION_FILES.includes(r.file) &&
  isOwned(r.table) &&
  unitOf(r.file) !== TABLE_OWNERS[r.table]

const refKey = (r: TableRef): string => `${r.file} -> ${r.table}`

export function staleTableViolations(refs: TableRef[], known: string[]): string[] {
  const present = new Set(refs.filter(isT1).map(refKey))
  return known.filter((k) => !present.has(k))
}

export function unownedTables(migrationsSource: string, owners: Record<string, Unit>): string[] {
  return [...migrationsSource.matchAll(/CREATE TABLE (\w+)/g)]
    .map((m) => m[1])
    .filter((t) => !Object.hasOwn(owners, t))
}

const refs: TableRef[] = listSourceFiles(ROOT)
  .map((abs) => ({ abs, file: relative(ROOT, abs).split('\\').join('/') }))
  .filter(({ file }) => file.startsWith('src/main/') && file.endsWith('.ts'))
  .flatMap(({ abs, file }) =>
    tableRefs(readFileSync(abs, 'utf8'))
      .filter(isOwned)
      .map((table) => ({ file, table }))
  )

describe('posse das tabelas do SQLite', () => {
  it('extrai tabelas de SELECT, JOIN, INSERT, REPLACE, UPDATE e DELETE', () => {
    const sql = `SELECT l.* FROM lessons l LEFT JOIN progress p ON p.lesson_id = l.id;
      INSERT OR REPLACE INTO cache_entries (x) VALUES (?); UPDATE courses SET speed = ?;
      DELETE FROM settings WHERE key = ?`
    expect(tableRefs(sql).sort()).toEqual([
      'cache_entries',
      'courses',
      'lessons',
      'progress',
      'settings'
    ])
  })

  it('ignora palavras que não são tabela conhecida', () => {
    expect(tableRefs("throw new Error('lesson not found: x')")).toEqual([])
  })

  it('T1: tabela só é referenciada pela unidade dona', () => {
    const violations = refs
      .filter(isT1)
      .map(refKey)
      .filter((k) => !KNOWN_TABLE_VIOLATIONS.includes(k))
    expect(violations).toEqual([])
  })

  it('T2: toda entrada de KNOWN_TABLE_VIOLATIONS ainda ocorre', () => {
    expect(
      staleTableViolations(refs, KNOWN_TABLE_VIOLATIONS).map(
        (k) => `remova de KNOWN_TABLE_VIOLATIONS: ${k}`
      )
    ).toEqual([])
  })

  it('T3: toda tabela criada em MIGRATIONS tem dono em TABLE_OWNERS', () => {
    const source = readFileSync(resolve(ROOT, OLD_MIGRATIONS), 'utf8')
    expect(unownedTables(source, TABLE_OWNERS)).toEqual([])
  })

  describe('regras (casos sintéticos)', () => {
    it('T1', () => {
      expect(isT1({ file: 'src/main/db/x.ts', table: 'courses' })).toBe(true)
      expect(isT1({ file: 'src/main/modules/learning/r.ts', table: 'courses' })).toBe(true)
      expect(isT1({ file: 'src/main/modules/catalog/r.ts', table: 'courses' })).toBe(false)
      expect(isT1({ file: 'src/main/platform/db/migrations.ts', table: 'courses' })).toBe(false)
      expect(isT1({ file: 'src/main/db/migrations.ts', table: 'courses' })).toBe(false)
      expect(isT1({ file: 'src/main/platform/settings.ts', table: 'settings' })).toBe(false)
      expect(isT1({ file: 'src/main/db/x.ts', table: 'unknown' })).toBe(false)
    })

    it('T2', () => {
      const r = [{ file: 'src/main/db/x.ts', table: 'courses' }]
      expect(staleTableViolations(r, ['src/main/db/x.ts -> courses'])).toEqual([])
      expect(staleTableViolations(r, ['src/main/db/y.ts -> courses'])).toEqual([
        'src/main/db/y.ts -> courses'
      ])
    })

    it('T3', () => {
      expect(unownedTables('CREATE TABLE courses (id)', TABLE_OWNERS)).toEqual([])
      expect(unownedTables('CREATE TABLE tags (id)', TABLE_OWNERS)).toEqual(['tags'])
    })
  })
})
