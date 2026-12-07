import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogRepository } from '../../../../src/main/modules/catalog'
import type { Db } from '../../../../src/main/platform/db/database'
import { MIGRATIONS, RESERVED_COLUMNS, migrate } from '../../../../src/main/platform/db/migrations'

let db: DatabaseSync

beforeEach(() => {
  db = new DatabaseSync(':memory:')
})

afterEach(() => db.close())

const version = (): number =>
  (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

const foreignKeys = (): number =>
  (db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys

const tables = (): string[] =>
  (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all() as { name: string }[]
  ).map((row) => row.name)

const ORPHAN = `
  CREATE TABLE p (id TEXT PRIMARY KEY);
  CREATE TABLE c (p_id TEXT REFERENCES p (id));
  INSERT INTO c (p_id) VALUES ('nope');
`

describe('migrate', () => {
  it('para na versão pedida', () => {
    migrate(db, 1)
    expect(version()).toBe(1)
    expect(tables()).toEqual([
      'cache_entries',
      'courses',
      'lessons',
      'materials',
      'nodes',
      'progress',
      'settings'
    ])
  })

  it('desfaz uma migração que falha e mantém a versão', () => {
    expect(() =>
      migrate(db, 2, [MIGRATIONS[0], 'CREATE TABLE t (x); INSERT INTO nope VALUES (1)'])
    ).toThrow()
    expect(version()).toBe(1)
    expect(tables()).not.toContain('t')
    expect(db.isTransaction).toBe(false)
  })

  it('recusa migração que quebra chave estrangeira', () => {
    expect(() => migrate(db, 2, [MIGRATIONS[0], ORPHAN])).toThrow(/chave estrangeira/)
    expect(version()).toBe(1)
    expect(tables()).not.toContain('c')
  })

  it('as FKs continuam ligadas depois de migrar e depois de falhar', () => {
    migrate(db, 1)
    expect(foreignKeys()).toBe(1)
    expect(() => migrate(db, 2, [MIGRATIONS[0], ORPHAN])).toThrow()
    expect(foreignKeys()).toBe(1)
  })
})

// Um banco v1 como os usuários têm: só MIGRATIONS[0] e linhas escritas à mão.
function seedV1(target: DatabaseSync): void {
  migrate(target, 1)
  target.exec(`
    INSERT INTO courses (id, peer_json, title, strategy, last_synced_message_id, imported_at)
    VALUES ('c1', '{"kind":"chat","id":"77","accessHash":"0"}', 'Grupo', 'guide', 40, 1000),
           ('c2', '{"kind":"channel","id":"88","accessHash":"9"}', 'Canal', 'chronological', 50, 1000);
    INSERT INTO nodes (id, course_id, parent_id, kind, number, title, ord)
    VALUES ('m1', 'c1', NULL, 'module', '1', 'Módulo', 0),
           ('s1', 'c1', 'm1', 'section', '1.1', 'Seção', 0);
    INSERT INTO lessons (id, course_id, node_id, message_id, code, number, title,
                         duration_sec, size_bytes, mime_type, ord, classified_by)
    VALUES ('l1', 'c1', 's1', 10, '#F001', '1.1', 'Aula 1', 60, 1000, 'video/mp4', 0, 'guide'),
           ('l2', 'c1', NULL, 11, NULL, NULL, 'Solta', 30, 500, 'video/mp4', 0, 'guide'),
           ('l3', 'c2', NULL, 10, NULL, NULL, 'Outra', 90, 2000, 'video/mp4', 0, 'chronological');
    INSERT INTO materials (id, course_id, message_id, code, file_name, size_bytes)
    VALUES ('x1', 'c1', 12, '#Doc001', 'a.zip', 10);
    INSERT INTO progress (lesson_id, position_sec, completed, completed_at, last_watched_at)
    VALUES ('l1', 42, 0, NULL, 999);
    INSERT INTO cache_entries (lesson_id, size_bytes, total_blocks, present, bytes_cached, last_access)
    VALUES ('l1', 1000, 1, x'01', 1000, 5);
    INSERT INTO settings (key, value) VALUES ('cacheLimitBytes', '123');
  `)
}

const ALL_TABLES = [
  'courses',
  'nodes',
  'lessons',
  'materials',
  'progress',
  'cache_entries',
  'settings'
]

const snapshot = (): Record<string, unknown[]> =>
  Object.fromEntries(
    ALL_TABLES.map((t) => [t, db.prepare(`SELECT rowid, * FROM ${t} ORDER BY rowid`).all()])
  )

// O CatalogRepository fala com o Db da plataforma; aqui ele envolve o banco cru.
const asDb = (sqlite: DatabaseSync): Db => ({
  run: (sql, ...params) => {
    sqlite.prepare(sql).run(...params)
  },
  get: <T>(sql: string, ...params: SQLInputValue[]) =>
    sqlite.prepare(sql).get(...params) as T | undefined,
  all: <T>(sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).all(...params) as T[],
  transaction: (work) => work(),
  close: () => sqlite.close()
})

const insertLesson = (id: string, courseId: string, messageId: number, nodeId = 'NULL'): void => {
  db.exec(`INSERT INTO lessons (id, course_id, node_id, message_id, title, duration_sec,
             size_bytes, mime_type, ord, classified_by)
           VALUES ('${id}', '${courseId}', ${nodeId}, ${messageId}, 't', 1, 1, 'video/mp4', 0, 'guide')`)
}

describe('migração v4', () => {
  it('acrescenta as marcas de edição em nodes e lessons, desligadas por padrão', () => {
    migrate(db)
    db.exec(`INSERT INTO courses (id, peer_json, title, strategy, last_synced_message_id, imported_at)
             VALUES ('c1', '{}', 'C', 'guide', 0, 0)`)
    db.exec(
      `INSERT INTO nodes (id, course_id, kind, title, ord) VALUES ('n1', 'c1', 'module', 'M', 0)`
    )
    insertLesson('l1', 'c1', 1)
    expect(db.prepare('SELECT title_locked, position_locked FROM nodes').all()).toEqual([
      { title_locked: 0, position_locked: 0 }
    ])
    expect(db.prepare('SELECT title_locked, position_locked FROM lessons').all()).toEqual([
      { title_locked: 0, position_locked: 0 }
    ])
  })
})

describe('migração v3', () => {
  it('acrescenta as colunas de capa, nulas nos cursos existentes', () => {
    seedV1(db)
    migrate(db)
    expect(version()).toBe(MIGRATIONS.length)
    expect(db.prepare('SELECT cover_path, cover_checked_at FROM courses').all()).toEqual([
      { cover_path: null, cover_checked_at: null },
      { cover_path: null, cover_checked_at: null }
    ])
  })
})

describe('migração v2', () => {
  it('migra um curso v1 com progresso e cache', () => {
    seedV1(db)
    const before = snapshot()
    migrate(db, 2)
    expect(version()).toBe(2)
    expect(snapshot()).toEqual(before)
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('preserva ids, rowids e a leitura do catálogo', () => {
    seedV1(db)
    const catalog = new CatalogRepository(asDb(db))
    const courses = catalog.listCourses()
    const structure = catalog.getCourseStructure('c1')
    migrate(db, 2)
    expect(catalog.listCourses()).toEqual(courses)
    expect(catalog.getCourseStructure('c1')).toEqual(structure)
    expect(catalog.findCourseByPeer({ kind: 'chat', id: '77', accessHash: '0' })).toBe('c1')
  })

  it('recusa aula repetida no mesmo curso', () => {
    seedV1(db)
    migrate(db)
    expect(() => insertLesson('dup', 'c1', 10)).toThrow(/UNIQUE constraint failed/)
    expect(() => insertLesson('ok', 'c2', 11)).not.toThrow()
  })

  it('recusa material repetido no mesmo curso', () => {
    seedV1(db)
    migrate(db)
    const add = (id: string, courseId: string): void => {
      db.exec(`INSERT INTO materials (id, course_id, message_id, file_name, size_bytes)
               VALUES ('${id}', '${courseId}', 12, 'b.zip', 1)`)
    }
    expect(() => add('dup', 'c1')).toThrow(/UNIQUE constraint failed/)
    expect(() => add('ok', 'c2')).not.toThrow()
  })

  it('recusa aula de curso inexistente', () => {
    seedV1(db)
    migrate(db)
    expect(() => insertLesson('o', 'nope', 99)).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => insertLesson('o', 'c1', 99, "'nope'")).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('recusa nó com pai inexistente', () => {
    seedV1(db)
    migrate(db)
    expect(() =>
      db.exec(`INSERT INTO nodes (id, course_id, parent_id, kind, title, ord)
               VALUES ('n', 'c1', 'nope', 'section', 't', 0)`)
    ).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('apagar um curso leva nós, aulas e materiais, e não toca progress nem cache_entries', () => {
    seedV1(db)
    migrate(db)
    db.exec("DELETE FROM courses WHERE id = 'c1'")
    const count = (sql: string): number => (db.prepare(sql).get() as { n: number }).n
    expect(count("SELECT count(*) n FROM nodes WHERE course_id = 'c1'")).toBe(0)
    expect(count("SELECT count(*) n FROM lessons WHERE course_id = 'c1'")).toBe(0)
    expect(count("SELECT count(*) n FROM materials WHERE course_id = 'c1'")).toBe(0)
    expect(count("SELECT count(*) n FROM lessons WHERE course_id = 'c2'")).toBe(1)
    expect(count('SELECT count(*) n FROM progress')).toBe(1)
    expect(count('SELECT count(*) n FROM cache_entries')).toBe(1)
  })

  it('banco v1 com aula órfã não migra e fica intacto', () => {
    seedV1(db)
    insertLesson('orphan', 'nope', 99)
    const before = snapshot()
    expect(() => migrate(db)).toThrow(/chave estrangeira/)
    expect(version()).toBe(1)
    expect(snapshot()).toEqual(before)
  })

  it('banco v1 com aula repetida no mesmo curso não migra e fica intacto', () => {
    seedV1(db)
    insertLesson('dup', 'c1', 10)
    const before = snapshot()
    expect(() => migrate(db)).toThrow(/UNIQUE constraint failed/)
    expect(version()).toBe(1)
    expect(snapshot()).toEqual(before)
  })

  it('toda coluna reservada existe no schema', () => {
    migrate(db)
    for (const { table, column } of RESERVED_COLUMNS) {
      const columns = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
        (c) => c.name
      )
      expect(columns.length, table).toBeGreaterThan(0)
      if (column !== '*') expect(columns, `${table}.${column}`).toContain(column)
    }
  })
})
