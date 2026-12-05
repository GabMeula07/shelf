import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCK, BlockCache } from '../../../src/main/media/block-cache'
import { LibraryStore } from '../../../src/main/db/library-store'
import { exportLesson, lessonFileName, lessonResolver } from '../../../src/main/media/lesson-media'

let root: string
let store: LibraryStore
let cache: BlockCache
let lessonId: string
const content = Buffer.alloc(BLOCK + 5, 7)

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lesson-media-'))
  store = new LibraryStore(join(root, 'library.db'))
  cache = new BlockCache(join(root, 'cache'), store)
  const courseId = store.saveImportedCourse(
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
  lessonId = store.getCourseTree(courseId).unassigned[0].id
})

afterEach(() => {
  store.close()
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
    await expect(lessonResolver(store, { openMedia })('../x')).rejects.toThrow('lesson not found')
    expect(openMedia).not.toHaveBeenCalled()
  })

  it('serves cached blocks offline and opens the media once, only when needed', async () => {
    const openMedia = vi.fn().mockRejectedValueOnce(new Error('TELEGRAM_CONNECT_FAILED'))
    const handle = await lessonResolver(store, { openMedia })(lessonId)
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

describe('exportLesson', () => {
  const handle = { sizeBytes: content.length, mimeType: 'video/mp4', fetchBlock }

  it('writes every block into a private folder and then enforces the limit', async () => {
    const enforce = vi.spyOn(cache, 'enforceLimit')
    const path = await exportLesson(cache, lessonId, handle, '../../a/b', root)
    expect(dirname(dirname(path))).toBe(root)
    expect(basename(path)).toBe('_.._a_b.mp4')
    expect(readFileSync(path).equals(content)).toBe(true)
    expect(enforce).toHaveBeenCalled()
  })

  it('leaves no partial file behind', async () => {
    const failing = {
      ...handle,
      fetchBlock: async (index: number) => {
        if (index) throw new Error('boom')
        return fetchBlock(index)
      }
    }
    await expect(exportLesson(cache, lessonId, failing, 'a', root)).rejects.toThrow('boom')
    expect(readdirSync(root).filter((name) => name.startsWith('curso-'))).toEqual([])
  })
})
