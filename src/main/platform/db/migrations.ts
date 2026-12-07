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
  `,
  // v2: FKs inside the catalog aggregate and one row per message in a course.
  // SQLite cannot add constraints with ALTER, so the tables are rebuilt, keeping rowid.
  // progress and cache_entries get no FK on purpose: a module never deletes another's rows.
  `
  CREATE TABLE nodes_new (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES nodes (id),
    kind TEXT NOT NULL,
    number TEXT,
    title TEXT NOT NULL,
    ord INTEGER NOT NULL
  );
  INSERT INTO nodes_new (rowid, id, course_id, parent_id, kind, number, title, ord)
    SELECT rowid, id, course_id, parent_id, kind, number, title, ord FROM nodes;
  DROP TABLE nodes;
  ALTER TABLE nodes_new RENAME TO nodes;

  CREATE TABLE lessons_new (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    node_id TEXT REFERENCES nodes (id),
    message_id INTEGER NOT NULL,
    code TEXT,
    number TEXT,
    title TEXT NOT NULL,
    duration_sec REAL NOT NULL,
    size_bytes INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    ord INTEGER NOT NULL,
    classified_by TEXT NOT NULL, -- reserved, see RESERVED_COLUMNS
    status TEXT NOT NULL DEFAULT 'ok', -- reserved, see RESERVED_COLUMNS
    UNIQUE (course_id, message_id)
  );
  INSERT INTO lessons_new (rowid, id, course_id, node_id, message_id, code, number, title,
                           duration_sec, size_bytes, mime_type, ord, classified_by, status)
    SELECT rowid, id, course_id, node_id, message_id, code, number, title,
           duration_sec, size_bytes, mime_type, ord, classified_by, status FROM lessons;
  DROP TABLE lessons;
  ALTER TABLE lessons_new RENAME TO lessons;

  -- reserved, see RESERVED_COLUMNS
  CREATE TABLE materials_new (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    message_id INTEGER NOT NULL,
    code TEXT,
    file_name TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    UNIQUE (course_id, message_id)
  );
  INSERT INTO materials_new (rowid, id, course_id, message_id, code, file_name, size_bytes)
    SELECT rowid, id, course_id, message_id, code, file_name, size_bytes FROM materials;
  DROP TABLE materials;
  ALTER TABLE materials_new RENAME TO materials;

  CREATE INDEX nodes_by_course ON nodes (course_id);
  CREATE INDEX nodes_by_parent ON nodes (parent_id);
  CREATE INDEX lessons_by_course ON lessons (course_id);
  CREATE INDEX lessons_by_node ON lessons (node_id);
  `,
  // v3: foto do chat como capa. cover_checked_at marca que a busca já foi tentada.
  `
  ALTER TABLE courses ADD COLUMN cover_path TEXT;
  ALTER TABLE courses ADD COLUMN cover_checked_at INTEGER;
  `,
  // v4: marcas do que o usuário editou em Organizar curso (spec §6: title_locked, position_locked).
  `
  ALTER TABLE nodes ADD COLUMN title_locked INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE nodes ADD COLUMN position_locked INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE lessons ADD COLUMN title_locked INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE lessons ADD COLUMN position_locked INTEGER NOT NULL DEFAULT 0;
  `,
  // v5: módulos disponíveis offline (spec §8.5). Sem FK: um módulo nunca apaga linhas de outro.
  `
  CREATE TABLE offline_lessons (
    node_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    PRIMARY KEY (node_id, lesson_id)
  );
  CREATE INDEX offline_by_lesson ON offline_lessons (lesson_id);
  `,
  // v6: materiais extraídos e a ligação de cada arquivo (spec de materiais §Decisões).
  // Sem FK: o módulo de materiais não depende das tabelas do catálogo.
  `
  CREATE TABLE material_packages (
    course_id TEXT NOT NULL,
    name TEXT NOT NULL,
    dir TEXT NOT NULL,
    extracted_at INTEGER NOT NULL,
    PRIMARY KEY (course_id, name)
  );
  CREATE TABLE material_files (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    package_name TEXT NOT NULL,
    rel_path TEXT NOT NULL,
    link_kind TEXT NOT NULL,
    link_id TEXT NOT NULL,
    linked_by TEXT NOT NULL,
    UNIQUE (course_id, package_name, rel_path)
  );
  CREATE INDEX material_files_by_link ON material_files (course_id, link_kind, link_id);
  `
]

/**
 * Written and never read, on purpose: kept for features the spec plans. Do not drop them.
 * `column: '*'` means the whole table.
 */
export const RESERVED_COLUMNS: readonly { table: string; column: string; reservedFor: string }[] = [
  {
    table: 'courses',
    column: 'last_synced_message_id',
    reservedFor: 'sincronização (spec §8.8): ponto de onde buscar mensagens novas'
  },
  {
    table: 'lessons',
    column: 'status',
    reservedFor: 'aula indisponível no Telegram (spec §6: ok | unavailable)'
  },
  {
    table: 'lessons',
    column: 'classified_by',
    reservedFor: 'reorganização manual e sincronização (spec §6, §8.8)'
  },
  { table: 'materials', column: '*', reservedFor: 'materiais (spec §8.7)' },
  ...['nodes', 'lessons'].flatMap((table) =>
    ['title_locked', 'position_locked'].map((column) => ({
      table,
      column,
      reservedFor: 'sincronização: não desfazer o que o usuário editou em Organizar curso'
    }))
  )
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
