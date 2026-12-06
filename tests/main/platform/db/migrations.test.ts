import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MIGRATIONS, migrate } from '../../../../src/main/platform/db/migrations'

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
