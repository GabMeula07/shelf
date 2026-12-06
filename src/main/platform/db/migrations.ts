import type { DatabaseSync } from 'node:sqlite'

// index + 1 is the PRAGMA user_version reached by applying the entry.
// MIGRATIONS[0] is the v1 schema that users have on disk: never edit it.
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE courses (
    id TEXT PRIMARY KEY,
    peer_json TEXT NOT NULL,
    title TEXT NOT NULL,
    strategy TEXT NOT NULL,
    last_synced_message_id INTEGER NOT NULL,
    speed REAL NOT NULL DEFAULT 1,
    imported_at INTEGER NOT NULL
  );
  CREATE TABLE nodes (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    parent_id TEXT,
    kind TEXT NOT NULL,
    number TEXT,
    title TEXT NOT NULL,
    ord INTEGER NOT NULL
  );
  CREATE TABLE lessons (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    node_id TEXT,
    message_id INTEGER NOT NULL,
    code TEXT,
    number TEXT,
    title TEXT NOT NULL,
    duration_sec REAL NOT NULL,
    size_bytes INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    ord INTEGER NOT NULL,
    classified_by TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ok'
  );
  CREATE TABLE progress (
    lesson_id TEXT PRIMARY KEY,
    position_sec REAL NOT NULL,
    completed INTEGER NOT NULL,
    completed_at INTEGER,
    last_watched_at INTEGER
  );
  CREATE TABLE materials (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    message_id INTEGER NOT NULL,
    code TEXT,
    file_name TEXT NOT NULL,
    size_bytes INTEGER NOT NULL
  );
  CREATE TABLE cache_entries (
    lesson_id TEXT PRIMARY KEY,
    size_bytes INTEGER NOT NULL,
    total_blocks INTEGER NOT NULL,
    present BLOB NOT NULL,
    bytes_cached INTEGER NOT NULL,
    last_access INTEGER NOT NULL
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE INDEX nodes_by_course ON nodes (course_id);
  CREATE INDEX lessons_by_course ON lessons (course_id);
  `
]

/**
 * Applies migrations up to `target`, one transaction each. FKs are off while a migration
 * runs (SQLite ignores the pragma inside a transaction and table rebuilds need it off),
 * checked before COMMIT, and back on afterwards whatever happens. A failing migration
 * rolls back and leaves the database at the previous version.
 */
export function migrate(
  db: DatabaseSync,
  target = MIGRATIONS.length,
  migrations: readonly string[] = MIGRATIONS
): void {
  const { user_version: current } = db.prepare('PRAGMA user_version').get() as {
    user_version: number
  }
  for (let version = current; version < target; version++) {
    db.exec('PRAGMA foreign_keys = OFF')
    try {
      db.exec('BEGIN')
      try {
        db.exec(migrations[version])
        const broken = db.prepare('PRAGMA foreign_key_check').all() as { table: string }[]
        if (broken.length > 0) {
          throw new Error(
            `migração ${version + 1}: chave estrangeira quebrada em ${broken[0].table}`
          )
        }
        db.exec(`PRAGMA user_version = ${version + 1}`)
        db.exec('COMMIT')
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK')
        throw error
      }
    } finally {
      db.exec('PRAGMA foreign_keys = ON')
    }
  }
}
