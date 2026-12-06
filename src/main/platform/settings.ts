import type { Db } from './db/database'

export class Settings {
  constructor(private readonly db: Db) {}

  get(key: string): string | null {
    const row = this.db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)
    return row?.value ?? null
  }

  set(key: string, value: string): void {
    this.db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value)
  }
}
