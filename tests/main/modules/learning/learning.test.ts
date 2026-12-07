import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CatalogRepository, CoverStore } from '../../../../src/main/modules/catalog'
import { Learning, ProgressRepository } from '../../../../src/main/modules/learning'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { classify } from '../../../../src/main/modules/course-structure'
import type { DraftLesson } from '../../../../src/main/modules/course-structure/types'
import type { CourseTree, NodeView } from '../../../../src/shared/types'
import type { CoursePeer } from '../../../../src/main/modules/catalog'
import { CAP_F001, CAP_F058, GUIDE_EXEMPLO, textMsg, video } from '../../../fixtures/messages'

const peer: CoursePeer = { kind: 'channel', id: '123', accessHash: '456' }
const course = classify([
  textMsg(1, GUIDE_EXEMPLO),
  video(9, 'Aula extra'),
  video(10, CAP_F001),
  video(11, CAP_F058),
  video(12, '#F005 O que é Python')
])

const allLessons = (nodes: NodeView[]): NodeView['lessons'] =>
  nodes.flatMap((n) => [...n.lessons, ...allLessons(n.children)])

const lessonId = (tree: CourseTree, code: string): string => {
  const found = allLessons(tree.modules).find((l) => l.code === code)
  if (!found) throw new Error(`lesson not found: ${code}`)
  return found.id
}

let db: Db
let catalog: CatalogRepository
let progress: ProgressRepository
let learning: Learning
let courseId: string
let f001: string
let f005: string
let f058: string
let extra: string

beforeEach(() => {
  db = openDatabase(':memory:')
  catalog = new CatalogRepository(db)
  progress = new ProgressRepository(db)
  learning = new Learning(catalog, progress)
  courseId = catalog.saveImportedCourse(peer, 'Curso Exemplo', course, 12)
  const tree = learning.getCourseTree(courseId)
  f001 = lessonId(tree, 'F001')
  f005 = lessonId(tree, 'F005')
  f058 = lessonId(tree, 'F058')
  extra = tree.unassigned[0].id
})

afterEach(() => {
  vi.useRealTimers()
  db.close()
})

describe('capa do curso', () => {
  it('has no cover URL for a course without photo', () => {
    expect(learning.listCourses()[0].coverUrl).toBeNull()
  })

  it('exposes the stored photo as a data URL', () => {
    const dir = mkdtempSync(join(tmpdir(), 'learning-'))
    try {
      const covers = new CoverStore(dir)
      catalog.setCover(courseId, covers.save(courseId, Buffer.from('img')), 1)
      const withCovers = new Learning(catalog, progress, Date.now, covers)
      expect(withCovers.listCourses()[0].coverUrl).toBe(
        `data:image/jpeg;base64,${Buffer.from('img').toString('base64')}`
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('course tree', () => {
  it('reproduces modules, sections and lessons in order', () => {
    const tree = learning.getCourseTree(courseId)
    expect(tree).toMatchObject({ id: courseId, title: 'Curso Exemplo', strategy: 'guide' })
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
    expect(tree.modules[1]).toMatchObject({
      number: '02',
      total: 1,
      completedCount: 0,
      lessons: []
    })
    expect(tree.unassigned).toEqual([
      {
        id: extra,
        code: null,
        number: null,
        title: 'Aula extra',
        durationSec: 60,
        status: 'not-started',
        watchedPercent: null
      }
    ])
  })

  it('throws for unknown ids', () => {
    expect(() => learning.getCourseTree('nope')).toThrow('nope')
    expect(() => learning.getLessonPlayback('nope')).toThrow('nope')
  })
})

describe('progress', () => {
  it('completes a lesson and sets the resume point', () => {
    expect(learning.listCourses()).toEqual([
      {
        id: courseId,
        title: 'Curso Exemplo',
        coverUrl: null,
        total: 4,
        completedCount: 0,
        percent: 0,
        resume: null
      }
    ])
    expect(learning.saveProgress(f001, 95, 100)).toEqual({ completed: true })
    const [first] = learning.getCourseTree(courseId).modules
    expect(first.completedCount).toBe(1)
    expect(first.lessons[0]).toMatchObject({ status: 'completed', watchedPercent: null })
    expect(learning.listCourses()[0]).toMatchObject({
      completedCount: 1,
      percent: 25,
      resume: { lessonId: f001, title: 'Apresentação', resumeAtSec: 95 }
    })
  })

  it('resumes the most recently watched lesson and never uncompletes', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    learning.saveProgress(f001, 95, 100)
    vi.setSystemTime(2000)
    learning.saveProgress(f058, 20, 100)
    expect(learning.listCourses()[0].resume?.lessonId).toBe(f058)
    vi.setSystemTime(3000)
    expect(learning.saveProgress(f001, 10, 100)).toEqual({ completed: true })
    expect(learning.listCourses()[0].resume).toMatchObject({ lessonId: f001, resumeAtSec: 10 })
  })

  it('marks lessons by hand without changing the resume point', () => {
    learning.setCompleted(f001, true)
    expect(learning.getCourseTree(courseId).modules[0].completedCount).toBe(1)
    expect(learning.listCourses()[0].resume).toBeNull()
    learning.setCompleted(f001, false)
    expect(learning.getCourseTree(courseId).modules[0].completedCount).toBe(0)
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
    const id = catalog.saveImportedCourse(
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
    return learning.getCourseTree(id).unassigned[0].id
  }

  it('learns the duration from playback so completion and resume agree', () => {
    const id = importOne(0)
    expect(learning.saveProgress(id, 99, 100)).toEqual({ completed: true })
    expect(learning.getLessonPlayback(id)).toMatchObject({ durationSec: 100, resumeAtSec: 0 })
  })

  it('keeps the stored duration when the reported one is unusable', () => {
    const id = importOne(60)
    for (const duration of [0, -1, NaN, Infinity]) learning.saveProgress(id, 10, duration)
    expect(learning.getLessonPlayback(id)).toMatchObject({ durationSec: 60, resumeAtSec: 10 })
  })

  it('completes against the stored duration when the reported one is unusable', () => {
    for (const duration of [0, -1, NaN, Infinity]) {
      const id = importOne(60)
      expect(learning.saveProgress(id, 55, duration)).toEqual({ completed: true })
    }
  })

  it('restarts a finished lesson in both playback and the course card', () => {
    const id = importOne(60)
    learning.saveProgress(id, 59.5, 60)
    expect(learning.getLessonPlayback(id).resumeAtSec).toBe(0)
    const card = learning.listCourses().find((c) => c.title === 'Sem duração')
    expect(card?.resume).toMatchObject({ lessonId: id, resumeAtSec: 0 })
  })

  it('ignores a non-finite position', () => {
    const id = importOne(60)
    learning.saveProgress(id, 10, 60)
    for (const position of [NaN, Infinity, -Infinity]) {
      expect(learning.saveProgress(id, position, 100)).toEqual({ completed: false })
    }
    expect(learning.getLessonPlayback(id)).toMatchObject({ durationSec: 60, resumeAtSec: 10 })
  })

  it('keeps the order inside nodes and chains the whole course', () => {
    const id = catalog.saveImportedCourse(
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
    const tree = learning.getCourseTree(id)
    const titles = (lessons: { title: string }[]): string[] => lessons.map((l) => l.title)
    expect(tree.modules.map((m) => m.title)).toEqual(['M1', 'M2'])
    expect(titles(tree.modules[0].lessons)).toEqual(['A', 'B', 'C'])
    expect(titles(tree.modules[0].children[0].lessons)).toEqual(['D', 'E'])
    expect(titles(tree.unassigned)).toEqual(['G', 'H'])

    const chain: string[] = []
    let next: string | null = tree.modules[0].lessons[0].id
    while (next && chain.length < 20) {
      const playback = learning.getLessonPlayback(next)
      chain.push(playback.title)
      next = playback.nextLessonId
    }
    expect(chain).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
  })
})

describe('playback', () => {
  it('describes how to play a lesson', () => {
    learning.saveProgress(f001, 42, 100)
    expect(learning.getLessonPlayback(f001)).toEqual({
      lessonId: f001,
      courseId,
      mimeType: 'video/mp4',
      sizeBytes: 1000,
      durationSec: 100,
      resumeAtSec: 42,
      speed: 1,
      nextLessonId: f005,
      title: 'Apresentação'
    })
  })

  it('carries no Telegram identity', () => {
    const keys = Object.keys(learning.getLessonPlayback(f001))
    expect(keys).not.toContain('peer')
    expect(keys).not.toContain('messageId')
  })

  it('chains lessons in pre-order, with unassigned last', () => {
    expect(learning.getLessonPlayback(f005).nextLessonId).toBe(f058)
    expect(learning.getLessonPlayback(f058).nextLessonId).toBe(extra)
    expect(learning.getLessonPlayback(extra).nextLessonId).toBeNull()
  })

  it('keeps the course speed', () => {
    learning.setCourseSpeed(courseId, 1.5)
    expect(learning.getLessonPlayback(f001).speed).toBe(1.5)
  })
})

describe('lesson and course must exist', () => {
  it('setCompleted rejects an unknown lesson without writing', () => {
    expect(() => learning.setCompleted('nope', true)).toThrow('lesson not found: nope')
    expect(progress.forLessons(['nope'])).toEqual(new Map())
  })

  it('saveProgress rejects an unknown lesson without writing', () => {
    expect(() => learning.saveProgress('nope', 1, 1)).toThrow('lesson not found: nope')
    expect(progress.forLessons(['nope'])).toEqual(new Map())
  })

  it('getCourseTree rejects an unknown course', () => {
    expect(() => learning.getCourseTree('nope')).toThrow('course not found: nope')
  })

  it('getLessonPlayback rejects an unknown lesson', () => {
    expect(() => learning.getLessonPlayback('nope')).toThrow('lesson not found: nope')
  })
})

describe('ProgressRepository', () => {
  it('returns only lessons that have a progress row', () => {
    expect(progress.forLessons(['nada'])).toEqual(new Map())
    expect(progress.forLessons([])).toEqual(new Map())
    learning.saveProgress(f001, 42, 100)
    expect(progress.forLessons([f001, f005]).get(f001)).toMatchObject({
      positionSec: 42,
      completed: false
    })
    expect(progress.forLessons([f001, f005]).has(f005)).toBe(false)
  })
})

describe('course speed', () => {
  it('refuses invalid speeds without writing', () => {
    learning.setCourseSpeed(courseId, 1.25)
    for (const speed of [NaN, 0, -1, Infinity]) {
      expect(() => learning.setCourseSpeed(courseId, speed)).toThrow(/^INVALID_SPEED$/)
    }
    expect(learning.getLessonPlayback(f001).speed).toBe(1.25)
  })

  it('ignores a valid speed for an unknown course', () => {
    expect(() => learning.setCourseSpeed('nope', 1.5)).not.toThrow()
  })
})

describe('library', () => {
  it('reads the progress of every course at once', () => {
    const otherId = catalog.saveImportedCourse(
      { kind: 'channel', id: '999', accessHash: null },
      'Outro',
      classify([video(1, 'Primeira'), video(2, 'Segunda')]),
      2
    )
    const other = learning.getCourseTree(otherId).modules[0].lessons
    learning.saveProgress(f001, 100, 100)
    learning.saveProgress(other[1].id, 30, 100)

    const forLessons = vi.spyOn(progress, 'forLessons')
    const cards = learning.listCourses()
    expect(forLessons).toHaveBeenCalledOnce()
    expect(cards).toEqual([
      {
        id: courseId,
        title: 'Curso Exemplo',
        coverUrl: null,
        total: 4,
        completedCount: 1,
        percent: 25,
        resume: { lessonId: f001, title: 'Apresentação', resumeAtSec: 0 }
      },
      {
        id: otherId,
        title: 'Outro',
        coverUrl: null,
        total: 2,
        completedCount: 0,
        percent: 0,
        resume: { lessonId: other[1].id, title: 'Segunda', resumeAtSec: 30 }
      }
    ])
  })
})

describe('progress as the screens show it', () => {
  it('counts the whole course, unassigned lessons included', () => {
    expect(learning.getCourseTree(courseId)).toMatchObject({
      total: 4,
      completedCount: 0,
      percent: 0
    })
    learning.saveProgress(f001, 95, 100)
    learning.setCompleted(extra, true)
    expect(learning.getCourseTree(courseId)).toMatchObject({
      total: 4,
      completedCount: 2,
      percent: 50
    })
  })

  it('describes each lesson by status and watched percentage', () => {
    learning.saveProgress(f058, 150, 600)
    const tree = learning.getCourseTree(courseId)
    const view = (id: string): unknown =>
      allLessons(tree.modules).find((lesson) => lesson.id === id)
    expect(view(f058)).toMatchObject({ status: 'in-progress', watchedPercent: 25 })
    expect(view(f001)).toMatchObject({ status: 'not-started', watchedPercent: null })
  })
})
