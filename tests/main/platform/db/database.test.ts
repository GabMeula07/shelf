import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'

let db: Db

beforeEach(() => {
  db = openDatabase(':memory:')
})

afterEach(() => {
  db.close()
})

describe('openDatabase', () => {
  it('reopens an existing database file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'library-'))
    try {
      const path = join(dir, 'library.db')
      const first = openDatabase(path)
      first.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'k', 'v')
      first.close()
      expect(() => first.get('SELECT value FROM settings WHERE key = ?', 'k')).toThrow()
      const reopened = openDatabase(path)
      expect(
        reopened.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'k')
      ).toEqual({
        value: 'v'
      })
      expect(reopened.get<{ user_version: number }>('PRAGMA user_version')).toEqual({
        user_version: 4
      })
      reopened.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('liga as chaves estrangeiras', () => {
    expect(db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
  })

  it('desfaz a transação quando o trabalho lança', () => {
    expect(() =>
      db.transaction(() => {
        db.run("INSERT INTO settings (key, value) VALUES ('a', '1')")
        throw new Error('boom')
      })
    ).toThrow('boom')
    expect(db.get("SELECT * FROM settings WHERE key = 'a'")).toBeUndefined()
  })
})
