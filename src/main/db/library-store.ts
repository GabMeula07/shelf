import type {
  ClassifiedCourse,
  CourseCard,
  CourseTree,
  LessonPlayback,
  LessonView,
  NodeView,
  PeerRef
} from '../../shared/types'
import { CatalogRepository } from '../modules/catalog'
import { applyProgress, resumeAt } from '../modules/learning'
import type { Db } from '../platform/db/database'
import { Settings } from '../platform/settings'

type CourseRow = { id: string; peer_json: string; title: string; strategy: string; speed: number }

type NodeRow = {
  id: string
  parent_id: string | null
  kind: NodeView['kind']
  number: string | null
  title: string
}

type LessonRow = {
  id: string
  course_id: string
  node_id: string | null
  message_id: number
  code: string | null
  number: string | null
  title: string
  duration_sec: number
  size_bytes: number
  mime_type: string
  position_sec: number | null
  completed: number | null
}

const SELECT_LESSONS = `
  SELECT l.*, p.position_sec, p.completed
  FROM lessons l LEFT JOIN progress p ON p.lesson_id = l.id`

const toLessonView = (row: LessonRow): LessonView => ({
  id: row.id,
  code: row.code,
  number: row.number,
  title: row.title,
  durationSec: row.duration_sec,
  positionSec: row.position_sec ?? 0,
  completed: row.completed === 1
})

// pre-order: the node's own lessons, then its children
const readingOrder = (nodes: NodeView[]): LessonView[] =>
  nodes.flatMap((node) => [...node.lessons, ...readingOrder(node.children)])

export class LibraryStore {
  private readonly settings: Settings
  private readonly catalog: CatalogRepository

  constructor(private readonly db: Db) {
    this.settings = new Settings(db)
    this.catalog = new CatalogRepository(db)
  }

  saveImportedCourse(
    peer: PeerRef,
    title: string,
    c: ClassifiedCourse,
    lastMessageId: number
  ): string {
    return this.catalog.saveImportedCourse(peer, title, c, lastMessageId)
  }

  findCourseByPeer(peer: PeerRef): string | null {
    return this.catalog.findCourseByPeer(peer)
  }

  listCourses(): CourseCard[] {
    const courses = this.db.all<{ id: string; title: string; total: number; completed: number }>(
      `SELECT c.id, c.title, COUNT(l.id) AS total, COALESCE(SUM(p.completed), 0) AS completed
       FROM courses c
       LEFT JOIN lessons l ON l.course_id = c.id
       LEFT JOIN progress p ON p.lesson_id = l.id
       GROUP BY c.id
       ORDER BY c.imported_at, c.rowid`
    )
    return courses.map(({ id, title, total, completed }) => {
      const last = this.db.get<LessonRow>(
        `${SELECT_LESSONS}
         WHERE l.course_id = ? AND p.last_watched_at IS NOT NULL
         ORDER BY p.last_watched_at DESC LIMIT 1`,
        id
      )
      const resume = last
        ? {
            lessonId: last.id,
            title: last.title,
            positionSec: resumeAt(last.position_sec ?? 0, last.duration_sec, last.completed === 1)
          }
        : null
      return { id, title, total, completed, resume }
    })
  }

  getCourseTree(courseId: string): CourseTree {
    const course = this.courseRow(courseId)
    const nodeRows = this.db.all<NodeRow>(
      'SELECT * FROM nodes WHERE course_id = ? ORDER BY ord',
      courseId
    )
    const lessonRows = this.db.all<LessonRow>(
      `${SELECT_LESSONS} WHERE l.course_id = ? ORDER BY l.ord`,
      courseId
    )

    const lessonsOf = (nodeId: string | null): LessonView[] =>
      lessonRows.filter((row) => row.node_id === nodeId).map(toLessonView)

    const childrenOf = (parentId: string | null): NodeView[] =>
      nodeRows
        .filter((row) => row.parent_id === parentId)
        .map(({ id, kind, number, title }) => {
          const children = childrenOf(id)
          const lessons = lessonsOf(id)
          const subtree = [...lessons, ...readingOrder(children)]
          return {
            id,
            kind,
            number,
            title,
            total: subtree.length,
            completed: subtree.filter((lesson) => lesson.completed).length,
            children,
            lessons
          }
        })

    return {
      id: course.id,
      title: course.title,
      strategy: course.strategy,
      modules: childrenOf(null),
      unassigned: lessonsOf(null)
    }
  }

  getLessonPlayback(lessonId: string): LessonPlayback {
    const lesson = this.lessonRow(lessonId)
    const course = this.courseRow(lesson.course_id)
    const tree = this.getCourseTree(course.id)
    const order = [...readingOrder(tree.modules), ...tree.unassigned]
    const next = order[order.findIndex((entry) => entry.id === lessonId) + 1]
    return {
      lessonId,
      courseId: course.id,
      peer: JSON.parse(course.peer_json) as PeerRef,
      messageId: lesson.message_id,
      mimeType: lesson.mime_type,
      sizeBytes: lesson.size_bytes,
      durationSec: lesson.duration_sec,
      startAtSec: resumeAt(lesson.position_sec ?? 0, lesson.duration_sec, lesson.completed === 1),
      speed: course.speed,
      nextLessonId: next?.id ?? null,
      title: lesson.title
    }
  }

  saveProgress(lessonId: string, positionSec: number, durationSec: number): { completed: boolean } {
    const lesson = this.lessonRow(lessonId)
    const prevCompleted = lesson.completed === 1
    if (!Number.isFinite(positionSec)) return { completed: prevCompleted }
    // the player knows the real duration; Telegram's can be 0 or wrong, and resume reads this one
    const reported = Number.isFinite(durationSec) && durationSec > 0
    const duration = reported ? durationSec : lesson.duration_sec
    this.db.run('UPDATE lessons SET duration_sec = ? WHERE id = ?', duration, lessonId)
    const next = applyProgress(prevCompleted, positionSec, duration)
    const now = Date.now()
    this.db.run(
      `INSERT INTO progress (lesson_id, position_sec, completed, completed_at, last_watched_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (lesson_id) DO UPDATE SET
         position_sec = excluded.position_sec,
         completed = excluded.completed,
         completed_at = COALESCE(progress.completed_at, excluded.completed_at),
         last_watched_at = excluded.last_watched_at`,
      lessonId,
      next.positionSec,
      Number(next.completed),
      next.completed ? now : null,
      now
    )
    return { completed: next.completed }
  }

  // marking by hand is not watching: last_watched_at stays as it is
  setCompleted(lessonId: string, completed: boolean): void {
    this.lessonRow(lessonId)
    this.db.run(
      `INSERT INTO progress (lesson_id, position_sec, completed, completed_at)
       VALUES (?, 0, ?, ?)
       ON CONFLICT (lesson_id) DO UPDATE SET
         completed = excluded.completed,
         completed_at = excluded.completed_at`,
      lessonId,
      Number(completed),
      completed ? Date.now() : null
    )
  }

  setCourseSpeed(courseId: string, speed: number): void {
    this.catalog.setCourseSpeed(courseId, speed)
  }

  getSetting(key: string): string | null {
    return this.settings.get(key)
  }

  setSetting(key: string, value: string): void {
    this.settings.set(key, value)
  }

  private courseRow(courseId: string): CourseRow {
    const row = this.db.get<CourseRow>('SELECT * FROM courses WHERE id = ?', courseId)
    if (!row) throw new Error(`course not found: ${courseId}`)
    return row
  }

  private lessonRow(lessonId: string): LessonRow {
    const row = this.db.get<LessonRow>(`${SELECT_LESSONS} WHERE l.id = ?`, lessonId)
    if (!row) throw new Error(`lesson not found: ${lessonId}`)
    return row
  }
}
