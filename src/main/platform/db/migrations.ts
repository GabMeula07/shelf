import type { DatabaseSync } from 'node:sqlite'

// index + 1 is the PRAGMA user_version reached by applying the entry
const MIGRATIONS = [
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

export function migrate(db: DatabaseSync): void {
  const { user_version: current } = db.prepare('PRAGMA user_version').get() as {
    user_version: number
  }
  for (let version = current; version < MIGRATIONS.length; version++) {
    db.exec(`BEGIN; ${MIGRATIONS[version]}; PRAGMA user_version = ${version + 1}; COMMIT;`)
  }
}
