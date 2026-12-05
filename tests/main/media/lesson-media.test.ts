import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCK, BlockCache } from '../../../src/main/media/block-cache'
import { CacheIndex } from '../../../src/main/modules/playback'
import { Settings } from '../../../src/main/platform/settings'
import { CatalogRepository } from '../../../src/main/modules/catalog'
import { Learning, ProgressRepository } from '../../../src/main/modules/learning'
import { openDatabase, type Db } from '../../../src/main/platform/db/database'
import { LessonExports, lessonFileName, lessonResolver } from '../../../src/main/media/lesson-media'

let root: string
let db: Db
let catalog: CatalogRepository
let cache: BlockCache
let lessonId: string
const content = Buffer.alloc(BLOCK + 5, 7)

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lesson-media-'))
  db = openDatabase(join(root, 'library.db'))
  catalog = new CatalogRepository(db)
  cache = new BlockCache(join(root, 'cache'), new CacheIndex(db), new Settings(db))
  const courseId = catalog.saveImportedCourse(
    { kind: 'chat', id: '1', accessHash: null },
    'Curso',
    {
      strategy: 'chronological',
      modules: [],
      materials: [],
      unassigned: [
        {
          messageId: 9,
          code: null,
          number: null,
          title: '../../a/b',
          durationSec: 1,
          sizeBytes: content.length,
          mimeType: 'video/mp4',
          classifiedBy: 'chronological'
        }
      ]
    },
    9
  )
  lessonId = new Learning(catalog, new ProgressRepository(db)).getCourseTree(courseId).unassigned[0]
    .id
})

afterEach(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})

const fetchBlock = async (index: number): Promise<Buffer> =>
  content.subarray(index * BLOCK, (index + 1) * BLOCK)

describe('lessonFileName', () => {
  it('cannot leave its folder or hide', () => {
    for (const title of ['../../etc/passwd', '..', '.oculto', 'a\\b\0c', '', '  ']) {
      const name = lessonFileName(title, 'video/mp4')
      expect(name).not.toMatch(/[/\\\0]/)
      expect(name.startsWith('.')).toBe(false)
      expect(name.endsWith('.mp4')).toBe(true)
      expect(name.length).toBeGreaterThan(4)
    }
  })

  it('keeps readable titles and picks the extension from the mime type only', () => {
    expect(lessonFileName('01 Introdução', 'video/x-matroska')).toBe('01 Introdução.mkv')
    expect(lessonFileName('x.sh', 'application/x-sh')).toBe('x.sh.mp4')
  })

  it('stays within the file name limit', () => {
    const name = lessonFileName('ç'.repeat(500), 'video/mp4')
    expect(Buffer.byteLength(name)).toBeLessThanOrEqual(204)
  })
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

describe('LessonExports', () => {
  const handle = { sizeBytes: content.length, mimeType: 'video/mp4', fetchBlock }
  const exportDirs = (): string[] =>
    readdirSync(root).filter((name) => name.startsWith('cursos-telegram-export-'))
  const run = (exports: LessonExports, src = handle, id = lessonId): Promise<string> =>
    exports.export(cache, id, src, '../../a/b')

  it('creates one private folder per run, only when needed', async () => {
    const exports = new LessonExports(root)
    expect(exportDirs()).toEqual([])
    const enforce = vi.spyOn(cache, 'enforceLimit')
    const first = await run(exports)
    const second = await run(exports, handle, 'other')
    expect(exportDirs()).toHaveLength(1)
    expect(dirname(dirname(first))).toBe(join(root, exportDirs()[0]))
    expect(statSync(join(root, exportDirs()[0])).mode & 0o777).toBe(0o700)
    expect(second).not.toBe(first)
    expect(basename(first)).toBe('_.._a_b.mp4')
    expect(readFileSync(first).equals(content)).toBe(true)
    expect(enforce).toHaveBeenCalled()
  })

  it('reuses a complete export, also for simultaneous requests', async () => {
    const exports = new LessonExports(root)
    const getBlock = vi.spyOn(cache, 'getBlock')
    const [a, b] = await Promise.all([run(exports), run(exports)])
    expect(await run(exports)).toBe(a)
    expect(b).toBe(a)
    expect(getBlock).toHaveBeenCalledTimes(2)
  })

  it('never leaves or reuses a partial file', async () => {
    const exports = new LessonExports(root)
    const failing = {
      ...handle,
      fetchBlock: async (index: number) => {
        if (index) throw new Error('boom')
        return fetchBlock(index)
      }
    }
    await expect(run(exports, failing)).rejects.toThrow('boom')
    const lessonDir = join(root, exportDirs()[0], lessonId)
    expect(readdirSync(lessonDir)).toEqual([])
    const path = await run(exports)
    truncateSync(path, 3)
    expect(readFileSync(await run(exports)).equals(content)).toBe(true)
  })

  it('starts a new folder if the old one vanished', async () => {
    const exports = new LessonExports(root)
    const first = await run(exports)
    rmSync(join(root, exportDirs()[0]), { recursive: true })
    const second = await run(exports)
    expect(second).not.toBe(first)
    expect(readFileSync(second).equals(content)).toBe(true)
  })

  it('removes its folder on dispose', async () => {
    const exports = new LessonExports(root)
    exports.dispose()
    await run(exports)
    exports.dispose()
    expect(exportDirs()).toEqual([])
  })

  it('removes only its own leftovers: exact name, real folder, same user', () => {
    const keep = [
      'curso-abc123',
      'cursos-telegram-export-',
      'cursos-telegram-export-abc1234',
      'cursos-telegram-export-ab.123',
      'x-cursos-telegram-export-abc123',
      'target'
    ]
    for (const name of keep) mkdirSync(join(root, name))
    writeFileSync(join(root, 'target', 'file'), 'x')
    writeFileSync(join(root, 'cursos-telegram-export-file01'), 'x')
    symlinkSync(join(root, 'target'), join(root, 'cursos-telegram-export-link01'))
    mkdirSync(join(root, 'cursos-telegram-export-Old123', 'lesson'), { recursive: true })

    LessonExports.removeLeftovers(root, process.getuid!() + 1)
    expect(readdirSync(root)).toContain('cursos-telegram-export-Old123')
    LessonExports.removeLeftovers(root)

    const left = readdirSync(root)
    expect(left).not.toContain('cursos-telegram-export-Old123')
    expect(left).toEqual(
      expect.arrayContaining([
        ...keep,
        'cursos-telegram-export-file01',
        'cursos-telegram-export-link01'
      ])
    )
    expect(readdirSync(join(root, 'target'))).toEqual(['file'])
  })

  it('ignores a temporary folder it cannot read', () => {
    expect(() => LessonExports.removeLeftovers(join(root, 'missing'))).not.toThrow()
  })
})
