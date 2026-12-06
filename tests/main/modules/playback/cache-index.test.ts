import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { CacheIndex } from '../../../../src/main/modules/playback/cache-index'
import type { CacheEntry } from '../../../../src/main/modules/playback/cache-index'

let db: Db
let index: CacheIndex

beforeEach(() => {
  db = openDatabase(':memory:')
  index = new CacheIndex(db)
})

afterEach(() => db.close())

const f001 = 'f001'
const f005 = 'f005'

const entry = (lesson: string, lastAccess: number): CacheEntry => ({
  lessonId: lesson,
  sizeBytes: 1000,
  totalBlocks: 24,
  present: new Uint8Array([0, 255, 128]),
  bytesCached: 500,
  lastAccess
})

describe('CacheIndex', () => {
  it('stores, updates, lists and deletes cache entries', () => {
    expect(index.get(f001)).toBeNull()
    index.put(entry(f001, 20))
    index.put(entry(f005, 10))
    expect(index.get(f001)).toEqual(entry(f001, 20))
    expect(index.listByLastAccess().map((e) => e.lessonId)).toEqual([f005, f001])
    index.put(entry(f005, 30))
    expect(index.listByLastAccess().map((e) => e.lessonId)).toEqual([f001, f005])
    index.delete(f001)
    expect(index.get(f001)).toBeNull()
  })

  it('reads entries written before the split', () => {
    // linha gravada com o SQL exato da versão anterior à divisão
    db.run(
      `INSERT OR REPLACE INTO cache_entries
    (lesson_id, size_bytes, total_blocks, present, bytes_cached, last_access)
    VALUES (?, ?, ?, ?, ?, ?)`,
      'l1',
      10,
      1,
      new Uint8Array([1]),
      10,
      5
    )
    expect(index.get('l1')).toEqual({
      lessonId: 'l1',
      sizeBytes: 10,
      totalBlocks: 1,
      present: new Uint8Array([1]),
      bytesCached: 10,
      lastAccess: 5
    })
  })
})
