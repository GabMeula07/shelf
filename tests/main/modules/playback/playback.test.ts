import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CatalogRepository, type ImportedLesson } from '../../../../src/main/modules/catalog'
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

const GIB = 1024 ** 3

/** Um módulo com duas aulas do mesmo tamanho de `content`, e o id do módulo. */
function saveModule(): { nodeId: string; lessonIds: string[] } {
  const lesson = (messageId: number, title: string): ImportedLesson => ({
    messageId,
    code: null,
    number: null,
    title,
    durationSec: 1,
    sizeBytes: content.length,
    mimeType: 'video/mp4',
    classifiedBy: 'chronological' as const
  })
  const courseId = catalog.saveImportedCourse(
    { kind: 'chat', id: '2', accessHash: null },
    'Outro curso',
    {
      strategy: 'chronological',
      modules: [
        {
          kind: 'module',
          number: '01',
          title: 'Comece por aqui',
          children: [],
          lessons: [lesson(1, 'A'), lesson(2, 'B')]
        }
      ],
      materials: [],
      unassigned: []
    },
    2
  )
  const [module] = catalog.getCourseStructure(courseId).modules
  return { nodeId: module.id, lessonIds: module.lessons.map((l) => l.id) }
}

const cached = (id: string): string => join(root, 'cache', `${id}.bin`)

describe('Playback cache limit', () => {
  it('reports the usage and the limit', async () => {
    const player = await start()
    expect(player.cacheUsage()).toEqual({ usedBytes: 0, limitBytes: 5 * GIB })
    await player.exportLesson(lessonId)
    expect(player.cacheUsage().usedBytes).toBe(content.length)
  })

  it('saves a valid limit and applies it at once', async () => {
    const player = await start()
    await player.exportLesson(lessonId)
    player.setCacheLimit(2 * GIB)
    expect(settings.get('cache.limitBytes')).toBe(String(2 * GIB))
    expect(player.cacheUsage().limitBytes).toBe(2 * GIB)
  })

  it.each([0, 1, GIB - 1, NaN, -5])('refuses %s and keeps the previous limit', async (bytes) => {
    const player = await start()
    expect(() => player.setCacheLimit(bytes)).toThrow('INVALID_CACHE_LIMIT')
    expect(settings.get('cache.limitBytes')).toBe(String(5 * GIB))
  })
})

describe('Playback offline modules', () => {
  const done = (player: Playback): void =>
    expect(player.listOffline().map((m) => m.state)).toEqual(['done'])

  it('downloads every lesson of the module in the background', async () => {
    const { nodeId, lessonIds } = saveModule()
    const player = await start()
    player.makeOffline(nodeId)
    await vi.waitFor(() => done(player))
    expect(player.listOffline()[0]).toMatchObject({
      nodeId,
      title: 'Comece por aqui',
      number: '01',
      courseTitle: 'Outro curso',
      lessonCount: 2,
      cachedBytes: 2 * content.length,
      totalBytes: 2 * content.length
    })
    for (const id of lessonIds) expect(existsSync(cached(id))).toBe(true)
  })

  it('keeps offline lessons out of the limit and out of the eviction', async () => {
    const { nodeId, lessonIds } = saveModule()
    const player = await start()
    player.makeOffline(nodeId)
    await vi.waitFor(() => done(player))
    expect(player.cacheUsage().usedBytes).toBe(0)

    await player.exportLesson(lessonId)
    settings.set('cache.limitBytes', '1')
    player.open(lessonId) // enforceLimit; a aula aberta fica
    const other = saveLesson(catalog, 'Outra')
    player.open(other)
    expect(existsSync(cached(lessonId))).toBe(false)
    for (const id of lessonIds) expect(existsSync(cached(id))).toBe(true)
  })

  it('release stops tracking and deletes the lessons from disk', async () => {
    const { nodeId, lessonIds } = saveModule()
    const player = await start()
    player.makeOffline(nodeId)
    await vi.waitFor(() => done(player))
    player.releaseOffline(nodeId)
    expect(player.listOffline()).toEqual([])
    for (const id of lessonIds) expect(existsSync(cached(id))).toBe(false)
  })

  it('shows a module as paused when the download fails, and resumes on make', async () => {
    const { nodeId } = saveModule()
    openMedia.mockRejectedValueOnce(new Error('OFFLINE'))
    const player = await start()
    player.makeOffline(nodeId)
    await vi.waitFor(() => expect(player.listOffline()[0]?.state).toBe('paused'))
    player.makeOffline(nodeId)
    await vi.waitFor(() => done(player))
  })

  it('refuses an unknown module', async () => {
    const player = await start()
    expect(() => player.makeOffline('x')).toThrow('NODE_NOT_FOUND')
  })

  it('forgets a module that Organizar curso deleted, keeping the bytes as plain cache', async () => {
    const { nodeId, lessonIds } = saveModule()
    const player = await start()
    player.makeOffline(nodeId)
    await vi.waitFor(() => done(player))
    db.run('UPDATE lessons SET node_id = NULL WHERE node_id = ?', nodeId)
    db.run('DELETE FROM nodes WHERE id = ?', nodeId)
    expect(player.listOffline()).toEqual([])
    expect(existsSync(cached(lessonIds[0]))).toBe(true)
    expect(player.cacheUsage().usedBytes).toBe(2 * content.length)
  })

  it('stop interrupts a running download', async () => {
    const { nodeId } = saveModule()
    const player = await start()
    player.makeOffline(nodeId)
    await player.stop()
    playback = null
  })
})
