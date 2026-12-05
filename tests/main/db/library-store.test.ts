import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LibraryStore } from '../../../src/main/db/library-store'
import { classify } from '../../../src/main/modules/course-structure'
import type {
  CacheEntry,
  CourseTree,
  DraftLesson,
  NodeView,
  PeerRef
} from '../../../src/shared/types'
import { CAP_F001, CAP_F058, GUIDE_ASIMOV, textMsg, video } from '../../fixtures/messages'

const peer: PeerRef = { kind: 'channel', id: '123', accessHash: '456' }
const course = classify([
  textMsg(1, GUIDE_ASIMOV),
  video(9, 'Aula extra'),
  video(10, CAP_F001),
  video(11, CAP_F058),
  video(12, '#F005 O que é Agno')
])

const allLessons = (nodes: NodeView[]): NodeView['lessons'] =>
  nodes.flatMap((n) => [...n.lessons, ...allLessons(n.children)])

const lessonId = (tree: CourseTree, code: string): string => {
  const found = allLessons(tree.modules).find((l) => l.code === code)
  if (!found) throw new Error(`lesson not found: ${code}`)
  return found.id
}

let store: LibraryStore
let courseId: string
let f001: string
let f005: string
let f058: string
let extra: string

beforeEach(() => {
  store = new LibraryStore(':memory:')
  courseId = store.saveImportedCourse(peer, 'Asimov', course, 12)
  const tree = store.getCourseTree(courseId)
  f001 = lessonId(tree, 'F001')
  f005 = lessonId(tree, 'F005')
  f058 = lessonId(tree, 'F058')
  extra = tree.unassigned[0].id
})

afterEach(() => {
  vi.useRealTimers()
  store.close()
})

describe('course tree', () => {
  it('reproduces modules, sections and lessons in order', () => {
    const tree = store.getCourseTree(courseId)
    expect(tree).toMatchObject({ id: courseId, title: 'Asimov', strategy: 'guide' })
    const shape = (n: NodeView): unknown => [
      n.kind,
      n.number,
      n.title,
      n.lessons.map((l) => l.code),
      n.children.map(shape)
    ]
    const expected = (n: (typeof course.modules)[number]): unknown => [
      n.kind,
      n.number,
      n.title,
      n.lessons.map((l) => l.code),
      n.children.map(expected)
    ]
    expect(tree.modules.map(shape)).toEqual(course.modules.map(expected))
    expect(tree.modules[1]).toMatchObject({ number: '02', total: 1, completed: 0, lessons: [] })
    expect(tree.unassigned).toEqual([
      {
        id: extra,
        code: null,
        number: null,
        title: 'Aula extra',
        durationSec: 60,
        positionSec: 0,
        completed: false
      }
    ])
  })

  it('throws for unknown ids', () => {
    expect(() => store.getCourseTree('nope')).toThrow('nope')
    expect(() => store.getLessonPlayback('nope')).toThrow('nope')
  })

  it('rolls back a failed import', () => {
    const broken = structuredClone(course)
    broken.unassigned[0].title = null as unknown as string
    expect(() => store.saveImportedCourse(peer, 'Quebrado', broken, 1)).toThrow()
    expect(store.listCourses().map((c) => c.title)).toEqual(['Asimov'])
  })
})

describe('progress', () => {
  it('completes a lesson and sets the resume point', () => {
    expect(store.listCourses()).toEqual([
      { id: courseId, title: 'Asimov', total: 4, completed: 0, resume: null }
    ])
    expect(store.saveProgress(f001, 95, 100)).toEqual({ completed: true })
    const [first] = store.getCourseTree(courseId).modules
    expect(first.completed).toBe(1)
    expect(first.lessons[0]).toMatchObject({ positionSec: 95, completed: true })
    expect(store.listCourses()[0]).toMatchObject({
      completed: 1,
      resume: { lessonId: f001, title: 'Apresentação', positionSec: 95 }
    })
  })

  it('resumes the most recently watched lesson and never uncompletes', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    store.saveProgress(f001, 95, 100)
    vi.setSystemTime(2000)
    store.saveProgress(f058, 20, 100)
    expect(store.listCourses()[0].resume?.lessonId).toBe(f058)
    vi.setSystemTime(3000)
    expect(store.saveProgress(f001, 10, 100)).toEqual({ completed: true })
    expect(store.listCourses()[0].resume).toMatchObject({ lessonId: f001, positionSec: 10 })
  })

  it('marks lessons by hand without changing the resume point', () => {
    store.setCompleted(f001, true)
    expect(store.getCourseTree(courseId).modules[0].completed).toBe(1)
    expect(store.listCourses()[0].resume).toBeNull()
    store.setCompleted(f001, false)
    expect(store.getCourseTree(courseId).modules[0].completed).toBe(0)
  })
})

describe('durations', () => {
  const lesson = (messageId: number, title: string, durationSec = 60): DraftLesson => ({
    messageId,
    code: null,
    number: null,
    title,
    durationSec,
    sizeBytes: 1000,
    mimeType: 'video/mp4',
    classifiedBy: 'caption'
  })

  const importOne = (durationSec: number): string => {
    const id = store.saveImportedCourse(
      peer,
      'Sem duração',
      {
        strategy: 'captions',
        modules: [],
        unassigned: [lesson(1, 'A', durationSec)],
        materials: []
      },
      1
    )
    return store.getCourseTree(id).unassigned[0].id
  }

  it('learns the duration from playback so completion and resume agree', () => {
    const id = importOne(0)
    expect(store.saveProgress(id, 99, 100)).toEqual({ completed: true })
    expect(store.getLessonPlayback(id)).toMatchObject({ durationSec: 100, startAtSec: 0 })
  })

  it('keeps the stored duration when the reported one is unusable', () => {
    const id = importOne(60)
    for (const duration of [0, -1, NaN, Infinity]) store.saveProgress(id, 10, duration)
    expect(store.getLessonPlayback(id)).toMatchObject({ durationSec: 60, startAtSec: 10 })
  })

  it('completes against the stored duration when the reported one is unusable', () => {
    for (const duration of [0, -1, NaN, Infinity]) {
      const id = importOne(60)
      expect(store.saveProgress(id, 55, duration)).toEqual({ completed: true })
    }
  })

  it('restarts a finished lesson in both playback and the course card', () => {
    const id = importOne(60)
    store.saveProgress(id, 59.5, 60)
    expect(store.getLessonPlayback(id).startAtSec).toBe(0)
    const card = store.listCourses().find((c) => c.title === 'Sem duração')
    expect(card?.resume).toMatchObject({ lessonId: id, positionSec: 0 })
  })

  it('ignores a non-finite position', () => {
    const id = importOne(60)
    store.saveProgress(id, 10, 60)
    for (const position of [NaN, Infinity, -Infinity]) {
      expect(store.saveProgress(id, position, 100)).toEqual({ completed: false })
    }
    expect(store.getLessonPlayback(id)).toMatchObject({ durationSec: 60, startAtSec: 10 })
  })

  it('keeps the order inside nodes and chains the whole course', () => {
    const id = store.saveImportedCourse(
      peer,
      'Ordem',
      {
        strategy: 'captions',
        modules: [
          {
            kind: 'module',
            number: '01',
            title: 'M1',
            lessons: [lesson(30, 'A'), lesson(10, 'B'), lesson(20, 'C')],
            children: [
              {
                kind: 'section',
                number: '01',
                title: 'S',
                lessons: [lesson(5, 'D'), lesson(4, 'E')],
                children: []
              }
            ]
          },
          { kind: 'module', number: '02', title: 'M2', lessons: [lesson(2, 'F')], children: [] }
        ],
        unassigned: [lesson(9, 'G'), lesson(1, 'H')],
        materials: []
      },
      30
    )
    const tree = store.getCourseTree(id)
    const titles = (lessons: { title: string }[]): string[] => lessons.map((l) => l.title)
    expect(tree.modules.map((m) => m.title)).toEqual(['M1', 'M2'])
    expect(titles(tree.modules[0].lessons)).toEqual(['A', 'B', 'C'])
    expect(titles(tree.modules[0].children[0].lessons)).toEqual(['D', 'E'])
    expect(titles(tree.unassigned)).toEqual(['G', 'H'])

    const chain: string[] = []
    let next: string | null = tree.modules[0].lessons[0].id
    while (next && chain.length < 20) {
      const playback = store.getLessonPlayback(next)
      chain.push(playback.title)
      next = playback.nextLessonId
    }
    expect(chain).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
  })
})

describe('playback', () => {
  it('describes how to play a lesson', () => {
    store.saveProgress(f001, 42, 100)
    expect(store.getLessonPlayback(f001)).toEqual({
      lessonId: f001,
      courseId,
      peer,
      messageId: 10,
      mimeType: 'video/mp4',
      sizeBytes: 1000,
      durationSec: 100,
      startAtSec: 42,
      speed: 1,
      nextLessonId: f005,
      title: 'Apresentação'
    })
  })

  it('chains lessons in pre-order, with unassigned last', () => {
    expect(store.getLessonPlayback(f005).nextLessonId).toBe(f058)
    expect(store.getLessonPlayback(f058).nextLessonId).toBe(extra)
    expect(store.getLessonPlayback(extra).nextLessonId).toBeNull()
  })

  it('keeps the course speed', () => {
    store.setCourseSpeed(courseId, 1.5)
    expect(store.getLessonPlayback(f001).speed).toBe(1.5)
  })
})

describe('cache entries and settings', () => {
  const entry = (lesson: string, lastAccess: number): CacheEntry => ({
    lessonId: lesson,
    sizeBytes: 1000,
    totalBlocks: 24,
    present: new Uint8Array([0, 255, 128]),
    bytesCached: 500,
    lastAccess
  })

  it('stores, updates, lists and deletes cache entries', () => {
    expect(store.getCacheEntry(f001)).toBeNull()
    store.putCacheEntry(entry(f001, 20))
    store.putCacheEntry(entry(f005, 10))
    expect(store.getCacheEntry(f001)).toEqual(entry(f001, 20))
    expect(store.listCacheEntriesByLastAccess().map((e) => e.lessonId)).toEqual([f005, f001])
    store.putCacheEntry(entry(f005, 30))
    expect(store.listCacheEntriesByLastAccess().map((e) => e.lessonId)).toEqual([f001, f005])
    store.deleteCacheEntry(f001)
    expect(store.getCacheEntry(f001)).toBeNull()
  })

  it('stores settings', () => {
    expect(store.getSetting('k')).toBeNull()
    store.setSetting('k', 'a')
    store.setSetting('k', 'b')
    expect(store.getSetting('k')).toBe('b')
  })

  it('reopens an existing database file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'library-'))
    try {
      const path = join(dir, 'library.db')
      const first = new LibraryStore(path)
      first.setSetting('k', 'v')
      first.close()
      expect(() => first.getSetting('k')).toThrow()
      const second = new LibraryStore(path)
      expect(second.getSetting('k')).toBe('v')
      second.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('find course by peer', () => {
  it('matches kind and id, ignoring the access hash', () => {
    expect(store.findCourseByPeer({ ...peer, accessHash: null })).toBe(courseId)
  })

  it('returns null for another id or kind', () => {
    expect(store.findCourseByPeer({ ...peer, id: '999' })).toBeNull()
    expect(store.findCourseByPeer({ ...peer, kind: 'chat' })).toBeNull()
  })
})
