import { randomUUID } from 'node:crypto'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type {
  CacheEntry,
  ClassifiedCourse,
  CourseCard,
  CourseTree,
  DraftLesson,
  DraftNode,
  LessonPlayback,
  LessonView,
  NodeView,
  PeerRef
} from '../../shared/types'
import { applyProgress, resumeAt } from '../modules/learning'
import { migrate } from './migrations'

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

type CacheRow = {
  lesson_id: string
  size_bytes: number
  total_blocks: number
  present: Uint8Array
  bytes_cached: number
  last_access: number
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

const toCacheEntry = (row: CacheRow): CacheEntry => ({
  lessonId: row.lesson_id,
  sizeBytes: row.size_bytes,
  totalBlocks: row.total_blocks,
  present: new Uint8Array(row.present),
  bytesCached: row.bytes_cached,
  lastAccess: row.last_access
})

// pre-order: the node's own lessons, then its children
const readingOrder = (nodes: NodeView[]): LessonView[] =>
  nodes.flatMap((node) => [...node.lessons, ...readingOrder(node.children)])

export class LibraryStore {
  private readonly db: DatabaseSync

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath)
    migrate(this.db)
  }

  close(): void {
    this.db.close()
  }

  saveImportedCourse(
    peer: PeerRef,
    title: string,
    c: ClassifiedCourse,
    lastMessageId: number
  ): string {
    const courseId = randomUUID()

    const insertLesson = (lesson: DraftLesson, nodeId: string | null, ord: number): void => {
      this.run(
        `INSERT INTO lessons (id, course_id, node_id, message_id, code, number, title,
           duration_sec, size_bytes, mime_type, ord, classified_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomUUID(),
        courseId,
        nodeId,
        lesson.messageId,
        lesson.code,
        lesson.number,
        lesson.title,
        lesson.durationSec,
        lesson.sizeBytes,
        lesson.mimeType,
        ord,
        lesson.classifiedBy
      )
    }

    const insertNode = (node: DraftNode, parentId: string | null, ord: number): void => {
      const nodeId = randomUUID()
      this.run(
        `INSERT INTO nodes (id, course_id, parent_id, kind, number, title, ord)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        nodeId,
        courseId,
        parentId,
        node.kind,
        node.number,
        node.title,
        ord
      )
      node.lessons.forEach((lesson, i) => insertLesson(lesson, nodeId, i))
      node.children.forEach((child, i) => insertNode(child, nodeId, i))
    }

    this.transaction(() => {
      this.run(
        `INSERT INTO courses (id, peer_json, title, strategy, last_synced_message_id, imported_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        courseId,
        JSON.stringify(peer),
        title,
        c.strategy,
        lastMessageId,
        Date.now()
      )
      c.modules.forEach((node, i) => insertNode(node, null, i))
      c.unassigned.forEach((lesson, i) => insertLesson(lesson, null, i))
      for (const material of c.materials) {
        this.run(
          `INSERT INTO materials (id, course_id, message_id, code, file_name, size_bytes)
           VALUES (?, ?, ?, ?, ?, ?)`,
          randomUUID(),
          courseId,
          material.messageId,
          material.code,
          material.fileName,
          material.sizeBytes
        )
      }
    })
    return courseId
  }

  // the access hash is not part of a chat's identity
  findCourseByPeer({ kind, id }: PeerRef): string | null {
    const row = this.get<{ id: string }>(
      `SELECT id FROM courses
       WHERE json_extract(peer_json, '$.kind') = ? AND json_extract(peer_json, '$.id') = ?`,
      kind,
      id
    )
    return row?.id ?? null
  }

  listCourses(): CourseCard[] {
    const courses = this.all<{ id: string; title: string; total: number; completed: number }>(
      `SELECT c.id, c.title, COUNT(l.id) AS total, COALESCE(SUM(p.completed), 0) AS completed
       FROM courses c
       LEFT JOIN lessons l ON l.course_id = c.id
       LEFT JOIN progress p ON p.lesson_id = l.id
       GROUP BY c.id
       ORDER BY c.imported_at, c.rowid`
    )
    return courses.map(({ id, title, total, completed }) => {
      const last = this.get<LessonRow>(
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
    const nodeRows = this.all<NodeRow>(
      'SELECT * FROM nodes WHERE course_id = ? ORDER BY ord',
      courseId
    )
    const lessonRows = this.all<LessonRow>(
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
    this.run('UPDATE lessons SET duration_sec = ? WHERE id = ?', duration, lessonId)
    const next = applyProgress(prevCompleted, positionSec, duration)
    const now = Date.now()
    this.run(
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
    this.run(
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
    this.run('UPDATE courses SET speed = ? WHERE id = ?', speed, courseId)
  }

  getCacheEntry(lessonId: string): CacheEntry | null {
    const row = this.get<CacheRow>('SELECT * FROM cache_entries WHERE lesson_id = ?', lessonId)
    return row ? toCacheEntry(row) : null
  }

  putCacheEntry(e: CacheEntry): void {
    this.run(
      `INSERT OR REPLACE INTO cache_entries
         (lesson_id, size_bytes, total_blocks, present, bytes_cached, last_access)
       VALUES (?, ?, ?, ?, ?, ?)`,
      e.lessonId,
      e.sizeBytes,
      e.totalBlocks,
      e.present,
      e.bytesCached,
      e.lastAccess
    )
  }

  deleteCacheEntry(lessonId: string): void {
    this.run('DELETE FROM cache_entries WHERE lesson_id = ?', lessonId)
  }

  listCacheEntriesByLastAccess(): CacheEntry[] {
    return this.all<CacheRow>('SELECT * FROM cache_entries ORDER BY last_access').map(toCacheEntry)
  }

  getSetting(key: string): string | null {
    const row = this.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)
    return row?.value ?? null
  }

  setSetting(key: string, value: string): void {
    this.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value)
  }

  private courseRow(courseId: string): CourseRow {
    const row = this.get<CourseRow>('SELECT * FROM courses WHERE id = ?', courseId)
    if (!row) throw new Error(`course not found: ${courseId}`)
    return row
  }

  private lessonRow(lessonId: string): LessonRow {
    const row = this.get<LessonRow>(`${SELECT_LESSONS} WHERE l.id = ?`, lessonId)
    if (!row) throw new Error(`lesson not found: ${lessonId}`)
    return row
  }

  private transaction(work: () => void): void {
    this.db.exec('BEGIN')
    try {
      work()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private run(sql: string, ...params: SQLInputValue[]): void {
    this.db.prepare(sql).run(...params)
  }

  private get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined
  }

  private all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[]
  }
}
