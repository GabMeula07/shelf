import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { migrate } from './migrations'

export interface Db {
  run(sql: string, ...params: SQLInputValue[]): void
  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined
  all<T>(sql: string, ...params: SQLInputValue[]): T[]
  /** BEGIN, work, COMMIT; ROLLBACK e relança se `work` lançar. */
  transaction(work: () => void): void
  close(): void
}

export function openDatabase(path: string): Db {
  const sqlite = new DatabaseSync(path)
  migrate(sqlite)
  // explicit: the default of node:sqlite is not guaranteed across Node versions
  sqlite.exec('PRAGMA foreign_keys = ON')
  return {
    run: (sql, ...params) => {
      sqlite.prepare(sql).run(...params)
    },
    get: <T>(sql: string, ...params: SQLInputValue[]) =>
      sqlite.prepare(sql).get(...params) as T | undefined,
    all: <T>(sql: string, ...params: SQLInputValue[]) => sqlite.prepare(sql).all(...params) as T[],
    transaction: (work) => {
      sqlite.exec('BEGIN')
      try {
        work()
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
    close: () => sqlite.close()
  }
}
