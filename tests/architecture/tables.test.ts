import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listSourceFiles, unitOf, type Unit } from './import-graph'
import { migrate } from '../../src/main/platform/db/migrations'

const ROOT = resolve(__dirname, '../..')

// Cada tabela do SQLite pertence a exatamente uma unidade.
const TABLE_OWNERS: Record<string, Unit> = {
  courses: 'module:catalog',
  nodes: 'module:catalog',
  lessons: 'module:catalog',
  materials: 'module:catalog',
  progress: 'module:learning',
  cache_entries: 'module:playback',
  offline_lessons: 'module:playback',
  material_packages: 'module:materials',
  material_files: 'module:materials',
  settings: 'platform'
}

// Catraca: só se removem entradas daqui, nunca se adicionam.
const KNOWN_TABLE_VIOLATIONS: string[] = []

// O arquivo de migrações pode citar qualquer tabela.
const MIGRATIONS_FILE = 'src/main/platform/db/migrations.ts'

export function tableRefs(source: string): string[] {
  const names = [
    ...source.matchAll(
      /\b(?:(?:FROM|JOIN|INTO|UPDATE)|(?:ALTER|DROP)\s+TABLE|CREATE\s+(?:UNIQUE\s+)?INDEX\s+\w+\s+ON)\s+([a-z_]+)/gi
    )
  ].map((m) => m[1].toLowerCase())
  return [...new Set(names)]
}

// T4: SQL com nome de tabela dinâmico, entre aspas, entre colchetes ou
// qualificado por schema escapa da leitura de tableRefs.
export const hasOpaqueTableRef = (source: string): boolean =>
  /\b(?:FROM|JOIN|INTO|UPDATE)\s+(?:\$\{|["`'[]|[a-z_]\w*\.)/i.test(
    // `import x from 'y'` e `export * from 'y'` não são SQL. Só um bloco `{...}` pode
    // atravessar linhas: sem ponto e vírgula, um `export const` não engole o SQL seguinte.
    source.replace(
      /^\s*(?:import|export)\b[^\n;{}]*?(?:\{[^}]*\}[^\n;{}]*?)?\bfrom\s+['"][^'"]*['"]/gm,
      ''
    )
  )

export type TableRef = { file: string; table: string }

const isOwned = (table: string): boolean => Object.hasOwn(TABLE_OWNERS, table)

// T1: true quando o arquivo referencia tabela de outra unidade.
export const isT1 = (r: TableRef): boolean =>
  r.file.startsWith('src/main/') &&
  r.file.endsWith('.ts') &&
  r.file !== MIGRATIONS_FILE &&
  isOwned(r.table) &&
  unitOf(r.file) !== TABLE_OWNERS[r.table]

const refKey = (r: TableRef): string => `${r.file} -> ${r.table}`

export function staleTableViolations(refs: TableRef[], known: string[]): string[] {
  const present = new Set(refs.filter(isT1).map(refKey))
  return known.filter((k) => !present.has(k))
}

export function unownedTables(tables: string[], owners: Record<string, Unit>): string[] {
  return tables.filter((t) => !Object.hasOwn(owners, t))
}

// As tabelas de um banco migrado, não o texto das migrações: uma reconstrução
// cria `x_new` e a renomeia para `x`.
function migratedTables(): string[] {
  const db = new DatabaseSync(':memory:')
  try {
    migrate(db)
    return (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as { name: string }[]
    ).map((row) => row.name)
  } finally {
    db.close()
  }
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

  it('T4: nenhum SQL em src/main usa nome de tabela opaco', () => {
    const offenders = listSourceFiles(ROOT)
      .map((abs) => ({ abs, file: relative(ROOT, abs).split('\\').join('/') }))
      .filter(
        ({ file }) =>
          file.startsWith('src/main/') && file.endsWith('.ts') && file !== MIGRATIONS_FILE
      )
      .filter(({ abs }) => hasOpaqueTableRef(readFileSync(abs, 'utf8')))
      .map(({ file }) => file)
    expect(offenders).toEqual([])
  })

  it('T3: toda tabela do banco migrado tem dono em TABLE_OWNERS', () => {
    expect(unownedTables(migratedTables(), TABLE_OWNERS)).toEqual([])
  })

  describe('regras (casos sintéticos)', () => {
    it('T1', () => {
      expect(isT1({ file: 'src/main/import/x.ts', table: 'courses' })).toBe(true)
      expect(isT1({ file: 'src/main/modules/learning/r.ts', table: 'courses' })).toBe(true)
      expect(isT1({ file: 'src/main/modules/catalog/r.ts', table: 'courses' })).toBe(false)
      expect(isT1({ file: 'src/main/platform/db/migrations.ts', table: 'courses' })).toBe(false)
      expect(isT1({ file: 'src/main/platform/settings.ts', table: 'settings' })).toBe(false)
      expect(isT1({ file: 'src/main/import/x.ts', table: 'unknown' })).toBe(false)
    })

    it('T2', () => {
      const r = [{ file: 'src/main/import/x.ts', table: 'courses' }]
      expect(staleTableViolations(r, ['src/main/import/x.ts -> courses'])).toEqual([])
      expect(staleTableViolations(r, ['src/main/import/y.ts -> courses'])).toEqual([
        'src/main/import/y.ts -> courses'
      ])
    })

    it('tableRefs: ALTER, DROP e CREATE INDEX', () => {
      expect(tableRefs('ALTER TABLE courses ADD COLUMN x')).toEqual(['courses'])
      expect(tableRefs('DROP TABLE progress')).toEqual(['progress'])
      expect(tableRefs('CREATE INDEX idx_a ON lessons (x)')).toEqual(['lessons'])
      expect(tableRefs('CREATE UNIQUE INDEX idx_b ON nodes (x)')).toEqual(['nodes'])
    })

    it('T4', () => {
      expect(hasOpaqueTableRef('SELECT * FROM ${table}')).toBe(true)
      expect(hasOpaqueTableRef('SELECT * FROM "courses"')).toBe(true)
      expect(hasOpaqueTableRef('SELECT * FROM `courses`')).toBe(true)
      expect(hasOpaqueTableRef("SELECT * FROM 'courses'")).toBe(true)
      expect(hasOpaqueTableRef('SELECT * FROM [courses]')).toBe(true)
      expect(hasOpaqueTableRef('SELECT * FROM main.courses')).toBe(true)
      expect(hasOpaqueTableRef('UPDATE ${t} SET x = 1')).toBe(true)
      expect(hasOpaqueTableRef('SELECT * FROM courses c JOIN lessons l')).toBe(false)
      expect(hasOpaqueTableRef("import { a } from './x'\nexport * from '../y'")).toBe(false)
      expect(
        hasOpaqueTableRef("import type {\n  A,\n  B\n} from '../x'\nexport * from '../y'")
      ).toBe(false)
      expect(hasOpaqueTableRef("import x, {\n  a\n} from './x'")).toBe(false)
      // sem ponto e vírgula: a remoção de um export não pode engolir o SQL linhas abaixo
      expect(
        hasOpaqueTableRef('export const x = 1\nconst q = 1\nconst s = \'select * from "courses"\'')
      ).toBe(true)
    })

    it('T3', () => {
      expect(unownedTables(['courses'], TABLE_OWNERS)).toEqual([])
      expect(unownedTables(['courses', 'tags'], TABLE_OWNERS)).toEqual(['tags'])
    })
  })
})
