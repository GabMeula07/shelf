import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BlockCache } from '../../../../src/main/modules/playback/block-cache'
import { CacheIndex } from '../../../../src/main/modules/playback/cache-index'
import { lessonResolver } from '../../../../src/main/modules/playback/lesson-resolver'
import { CatalogRepository } from '../../../../src/main/modules/catalog'
import { Settings } from '../../../../src/main/platform/settings'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { content, fetchBlock, saveLesson } from './lesson-fixture'

let root: string
let db: Db
let catalog: CatalogRepository
let cache: BlockCache
let lessonId: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lesson-resolver-'))
  db = openDatabase(join(root, 'library.db'))
  catalog = new CatalogRepository(db)
  cache = new BlockCache(join(root, 'cache'), new CacheIndex(db), new Settings(db))
  lessonId = saveLesson(catalog)
})

afterEach(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})

describe('lessonResolver', () => {
  it('rejects unknown ids without touching Telegram', async () => {
    const openMedia = vi.fn()
    await expect(lessonResolver(catalog, { openMedia })('../x')).rejects.toThrow('lesson not found')
    expect(openMedia).not.toHaveBeenCalled()
  })

  it('serves cached blocks offline and opens the media once, only when needed', async () => {
    const openMedia = vi.fn().mockRejectedValueOnce(new Error('TELEGRAM_CONNECT_FAILED'))
    const handle = await lessonResolver(catalog, { openMedia })(lessonId)
    expect(handle.sizeBytes).toBe(content.length)
    expect(handle.mimeType).toBe('video/mp4')
    expect(openMedia).not.toHaveBeenCalled()
    await expect(handle.fetchBlock(0)).rejects.toThrow('TELEGRAM_CONNECT_FAILED')
    openMedia.mockResolvedValue({ ...handle, fetchBlock })
    await cache.getBlock(lessonId, handle, 0)
    await cache.getBlock(lessonId, handle, 1)
    await cache.getBlock(lessonId, handle, 0)
    expect(openMedia).toHaveBeenCalledTimes(2)
    expect(openMedia).toHaveBeenLastCalledWith({ kind: 'chat', id: '1', accessHash: null }, 9)
  })
})
