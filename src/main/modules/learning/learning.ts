import type {
  CourseCard,
  CourseTree,
  LessonPlayback,
  LessonView,
  NodeView
} from '../../../shared/types'
import { readingOrder } from '../catalog'
import type { CatalogRepository, CoverStore, StructureLesson, StructureNode } from '../catalog'
import { applyProgress, lessonStatus, percentOf, resumeAt, watchedPercent } from './progress'
import type { LessonProgress, ProgressRepository } from './progress-repository'

const NO_PROGRESS: LessonProgress = { positionSec: 0, completed: false, lastWatchedAt: null }

export class Learning {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly progress: ProgressRepository,
    private readonly now: () => number = () => Date.now(),
    private readonly covers?: CoverStore
  ) {}

  listCourses(): CourseCard[] {
    const courses = this.catalog.listCourses()
    // uma leitura para a biblioteca inteira, não uma por curso
    const progress = this.progress.forLessons(
      courses.flatMap(({ lessons }) => lessons.map((lesson) => lesson.id))
    )
    return courses.map(({ id, title, lessons, coverPath }) => {
      let last: StructureLesson | null = null
      let lastAt = -Infinity
      let completed = 0
      for (const lesson of lessons) {
        const p = progress.get(lesson.id)
        if (!p) continue
        if (p.completed) completed += 1
        if (p.lastWatchedAt !== null && p.lastWatchedAt > lastAt) {
          last = lesson
          lastAt = p.lastWatchedAt
        }
      }
      const resume = last
        ? {
            lessonId: last.id,
            title: last.title,
            resumeAtSec: resumeAt(
              progress.get(last.id)?.positionSec ?? 0,
              last.durationSec,
              progress.get(last.id)?.completed ?? false
            )
          }
        : null
      return {
        id,
        title,
        coverUrl: this.covers?.dataUrl(coverPath) ?? null,
        total: lessons.length,
        completedCount: completed,
        percent: percentOf(completed, lessons.length),
        resume
      }
    })
  }

  getCourseTree(courseId: string): CourseTree {
    const structure = this.catalog.getCourseStructure(courseId)
    const order = readingOrder(structure)
    const progress = this.progress.forLessons(order.map((lesson) => lesson.id))
    const completedCount = order.filter((lesson) => progress.get(lesson.id)?.completed).length

    const toLessonView = (lesson: StructureLesson): LessonView => {
      const p = progress.get(lesson.id) ?? NO_PROGRESS
      const status = lessonStatus(p.positionSec, p.completed)
      return {
        id: lesson.id,
        code: lesson.code,
        number: lesson.number,
        title: lesson.title,
        durationSec: lesson.durationSec,
        status,
        watchedPercent: watchedPercent(p.positionSec, lesson.durationSec, status)
      }
    }

    const toNodeView = (node: StructureNode): NodeView => {
      const children = node.children.map(toNodeView)
      const lessons = node.lessons.map(toLessonView)
      const subtree = readingOrder({ modules: [node], unassigned: [] })
      return {
        id: node.id,
        kind: node.kind,
        number: node.number,
        title: node.title,
        total: subtree.length,
        completedCount: subtree.filter((lesson) => progress.get(lesson.id)?.completed).length,
        children,
        lessons
      }
    }

    return {
      id: structure.id,
      title: structure.title,
      strategy: structure.strategy,
      total: order.length,
      completedCount,
      percent: percentOf(completedCount, order.length),
      modules: structure.modules.map(toNodeView),
      unassigned: structure.unassigned.map(toLessonView)
    }
  }

  getLessonPlayback(lessonId: string): LessonPlayback {
    const lesson = this.catalog.getLesson(lessonId)
    const structure = this.catalog.getCourseStructure(lesson.courseId)
    const order = readingOrder(structure)
    const next = order[order.findIndex((entry) => entry.id === lessonId) + 1]
    const p = this.progress.forLessons([lessonId]).get(lessonId) ?? NO_PROGRESS
    return {
      lessonId,
      courseId: lesson.courseId,
      mimeType: lesson.mimeType,
      sizeBytes: lesson.sizeBytes,
      durationSec: lesson.durationSec,
      resumeAtSec: resumeAt(p.positionSec, lesson.durationSec, p.completed),
      speed: structure.speed,
      nextLessonId: next?.id ?? null,
      title: lesson.title
    }
  }

  saveProgress(lessonId: string, positionSec: number, durationSec: number): { completed: boolean } {
    const lesson = this.catalog.getLesson(lessonId)
    const prev = this.progress.forLessons([lessonId]).get(lessonId) ?? NO_PROGRESS
    if (!Number.isFinite(positionSec)) return { completed: prev.completed }
    // the player knows the real duration; Telegram's can be 0 or wrong, and resume reads this one
    const reported = Number.isFinite(durationSec) && durationSec > 0
    const duration = reported ? durationSec : lesson.durationSec
    if (reported) this.catalog.setLessonDuration(lessonId, duration)
    const next = applyProgress(prev.completed, positionSec, duration)
    this.progress.record(lessonId, next.positionSec, next.completed, this.now())
    return { completed: next.completed }
  }

  setCompleted(lessonId: string, completed: boolean): void {
    this.catalog.getLesson(lessonId)
    this.progress.mark(lessonId, completed, this.now())
  }

  setCourseSpeed(courseId: string, speed: number): void {
    if (!Number.isFinite(speed) || speed <= 0) throw new Error('INVALID_SPEED')
    this.catalog.setCourseSpeed(courseId, speed)
  }
}
