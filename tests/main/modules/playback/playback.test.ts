import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CatalogRepository } from '../../../../src/main/modules/catalog'
import { Playback } from '../../../../src/main/modules/playback'
import { BlockCache } from '../../../../src/main/modules/playback/block-cache'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { Settings } from '../../../../src/main/platform/settings'
import { content, fetchBlock, saveLesson } from './lesson-fixture'

let root: string
let tmpRoot: string
let db: Db
let settings: Settings
let catalog: CatalogRepository
let lessonId: string
let playback: Playback | null

const openMedia = vi.fn(async () => ({
  sizeBytes: content.length,
  mimeType: 'video/mp4',
  fetchBlock
}))

const start = async (): Promise<Playback> => {
  playback = await Playback.start({
    db,
    settings,
    catalog,
    gateway: { openMedia },
    cacheDir: join(root, 'cache'),
    tmpRoot
  })
  return playback
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'playback-'))
  tmpRoot = join(root, 'tmp')
  mkdirSync(tmpRoot)
  db = openDatabase(join(root, 'library.db'))
  settings = new Settings(db)
  catalog = new CatalogRepository(db)
  lessonId = saveLesson(catalog, 'Aula 1')
  playback = null
})

afterEach(async () => {
  vi.restoreAllMocks()
  await playback?.stop()
  db.close()
  rmSync(root, { recursive: true, force: true })
})

describe('Playback', () => {
  it('writes the default cache limit only when unset', async () => {
    await start()
    expect(settings.get('cache.limitBytes')).toBe('5368709120')
  })

  it('keeps a cache limit the user already has', async () => {
    settings.set('cache.limitBytes', '1000')
    await start()
    expect(settings.get('cache.limitBytes')).toBe('1000')
  })

  it('removes export leftovers from previous runs on start', async () => {
    const leftover = join(tmpRoot, 'cursos-telegram-export-abc123')
    mkdirSync(leftover)
    await start()
    expect(existsSync(leftover)).toBe(false)
  })

  it('opens a known lesson and returns a tokenized local URL', async () => {
    const url = (await start()).open(lessonId)
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v\/.+\?t=[0-9a-f]{64}$/)
  })

  it('refuses an unknown lesson before touching the cache', async () => {
    const setActive = vi.spyOn(BlockCache.prototype, 'setActive')
    const player = await start()
    expect(() => player.open('x')).toThrow('lesson not found: x')
    expect(setActive).not.toHaveBeenCalled()
  })

  it('exports a whole lesson through the cache', async () => {
    const path = await (await start()).exportLesson(lessonId)
    expect(statSync(path).size).toBe(content.length)
    expect(basename(path)).toBe('Aula 1.mp4')
  })

  it('stop closes the server and removes the export folder', async () => {
    const player = await start()
    const url = player.open(lessonId)
    await player.exportLesson(lessonId)
    expect(readdirSync(tmpRoot)).toHaveLength(1)
    await player.stop()
    playback = null
    await expect(fetch(url)).rejects.toThrow()
    expect(readdirSync(tmpRoot)).toEqual([])
  })

  it('stop fecha o cache antes do banco', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    openMedia.mockImplementationOnce(async () => ({
      sizeBytes: content.length,
      mimeType: 'video/mp4',
      fetchBlock: async (index: number) => {
        await gate
        return fetchBlock(index)
      }
    }))
    const player = await start()
    const exporting = player.exportLesson(lessonId).catch((error: Error) => error)
    await vi.waitFor(() => expect(openMedia).toHaveBeenCalled())
    await player.stop()
    playback = null
    db.close()
    db = openDatabase(':memory:') // o afterEach fecha este
    release()
    expect(await exporting).toMatchObject({ message: 'CACHE_CLOSED' })
  })
})
