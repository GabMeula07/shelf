import type { Db } from '../../platform/db/database'

export type CacheEntry = {
  lessonId: string
  sizeBytes: number
  totalBlocks: number
  present: Uint8Array
  bytesCached: number
  lastAccess: number
}

type CacheRow = {
  lesson_id: string
  size_bytes: number
  total_blocks: number
  present: Uint8Array
  bytes_cached: number
  last_access: number
}

const toCacheEntry = (row: CacheRow): CacheEntry => ({
  lessonId: row.lesson_id,
  sizeBytes: row.size_bytes,
  totalBlocks: row.total_blocks,
  present: new Uint8Array(row.present),
  bytesCached: row.bytes_cached,
  lastAccess: row.last_access
})

export class CacheIndex {
  constructor(private readonly db: Db) {}

  get(lessonId: string): CacheEntry | null {
    const row = this.db.get<CacheRow>('SELECT * FROM cache_entries WHERE lesson_id = ?', lessonId)
    return row ? toCacheEntry(row) : null
  }

  put(e: CacheEntry): void {
    this.db.run(
      `INSERT OR REPLACE INTO cache_entries
         (lesson_id, size_bytes, total_blocks, present, bytes_cached, last_access)
       VALUES (?, ?, ?, ?, ?, ?)`,
      e.lessonId,
      e.sizeBytes,
      e.totalBlocks,
      e.present,
      e.bytesCached,
      e.lastAccess
    )
  }

  delete(lessonId: string): void {
    this.db.run('DELETE FROM cache_entries WHERE lesson_id = ?', lessonId)
  }

  listByLastAccess(): CacheEntry[] {
    return this.db
      .all<CacheRow>('SELECT * FROM cache_entries ORDER BY last_access')
      .map(toCacheEntry)
  }
}
