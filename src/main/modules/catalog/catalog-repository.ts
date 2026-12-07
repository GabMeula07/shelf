import { randomUUID } from 'node:crypto'
import type { Db } from '../../platform/db/database'
import { readingOrder } from './reading-order'
import type {
  CatalogLesson,
  CatalogMaterial,
  CatalogNode,
  CoursePeer,
  CourseStructure,
  CourseSummary,
  ImportedCourse,
  ImportedLesson,
  ImportedNode,
  StructureLesson,
  StructureNode
} from './types'

type CourseRow = {
  id: string
  peer_json: string
  title: string
  strategy: string
  speed: number
  cover_path: string | null
}

type NodeRow = {
  id: string
  course_id: string
  parent_id: string | null
  kind: StructureNode['kind']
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
}

const toStructureLesson = (row: LessonRow): StructureLesson => ({
  id: row.id,
  code: row.code,
  number: row.number,
  title: row.title,
  durationSec: row.duration_sec
})

function buildStructure(
  course: CourseRow,
  nodeRows: NodeRow[],
  lessonRows: LessonRow[]
): CourseStructure {
  const lessonsOf = (nodeId: string | null): StructureLesson[] =>
    lessonRows.filter((row) => row.node_id === nodeId).map(toStructureLesson)

  const childrenOf = (parentId: string | null): StructureNode[] =>
    nodeRows
      .filter((row) => row.parent_id === parentId)
      .map(({ id, kind, number, title }) => ({
        id,
        kind,
        number,
        title,
        children: childrenOf(id),
        lessons: lessonsOf(id)
      }))

  return {
    id: course.id,
    title: course.title,
    strategy: course.strategy,
    speed: course.speed,
    modules: childrenOf(null),
    unassigned: lessonsOf(null)
  }
}

export class CatalogRepository {
  constructor(private readonly db: Db) {}

  saveImportedCourse(
    peer: CoursePeer,
    title: string,
    c: ImportedCourse,
    lastMessageId: number,
    cover: { path: string } | null = null
  ): string {
    const courseId = randomUUID()

    const insertLesson = (lesson: ImportedLesson, nodeId: string | null, ord: number): void => {
      this.db.run(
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

    const insertNode = (node: ImportedNode, parentId: string | null, ord: number): void => {
      const nodeId = randomUUID()
      this.db.run(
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

    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO courses (id, peer_json, title, strategy, last_synced_message_id, imported_at,
           cover_path, cover_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        courseId,
        JSON.stringify(peer),
        title,
        c.strategy,
        lastMessageId,
        Date.now(),
        cover?.path ?? null,
        cover ? Date.now() : null
      )
      c.modules.forEach((node, i) => insertNode(node, null, i))
      c.unassigned.forEach((lesson, i) => insertLesson(lesson, null, i))
      for (const material of c.materials) {
        this.db.run(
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

  /** `path` null records an attempt that found no photo, so it is not repeated. */
  setCover(courseId: string, path: string | null, checkedAt: number): void {
    this.db.run(
      'UPDATE courses SET cover_path = ?, cover_checked_at = ? WHERE id = ?',
      path,
      checkedAt,
      courseId
    )
  }

  coursesWithoutCover(): { id: string; peer: CoursePeer }[] {
    return this.db
      .all<{ id: string; peer_json: string }>(
        'SELECT id, peer_json FROM courses WHERE cover_path IS NULL AND cover_checked_at IS NULL ORDER BY imported_at'
      )
      .map(({ id, peer_json }) => ({ id, peer: JSON.parse(peer_json) as CoursePeer }))
  }

  // the access hash is not part of a chat's identity
  findCourseByPeer({ kind, id }: CoursePeer): string | null {
    const row = this.db.get<{ id: string }>(
      `SELECT id FROM courses
       WHERE json_extract(peer_json, '$.kind') = ? AND json_extract(peer_json, '$.id') = ?`,
      kind,
      id
    )
    return row?.id ?? null
  }

  // three queries for the whole catalog, whatever the number of courses
  listCourses(): CourseSummary[] {
    const courses = this.db.all<CourseRow>('SELECT * FROM courses ORDER BY imported_at, rowid')
    const nodes = this.db.all<NodeRow>('SELECT * FROM nodes ORDER BY ord')
    const lessons = this.db.all<LessonRow>('SELECT * FROM lessons ORDER BY ord')
    return courses.map((course) => {
      const structure = buildStructure(
        course,
        nodes.filter((row) => row.course_id === course.id),
        lessons.filter((row) => row.course_id === course.id)
      )
      return {
        id: course.id,
        title: course.title,
        lessons: readingOrder(structure),
        coverPath: course.cover_path
      }
    })
  }

  getCourseStructure(courseId: string): CourseStructure {
    const course = this.db.get<CourseRow>('SELECT * FROM courses WHERE id = ?', courseId)
    if (!course) throw new Error(`course not found: ${courseId}`)
    const nodes = this.db.all<NodeRow>(
      'SELECT * FROM nodes WHERE course_id = ? ORDER BY ord',
      courseId
    )
    const lessons = this.db.all<LessonRow>(
      'SELECT * FROM lessons WHERE course_id = ? ORDER BY ord',
      courseId
    )
    return buildStructure(course, nodes, lessons)
  }

  /** Os documentos do chat que não são aula, na ordem das mensagens. */
  listMaterials(courseId: string): CatalogMaterial[] {
    return this.db
      .all<{ id: string; message_id: number; file_name: string; size_bytes: number }>(
        'SELECT id, message_id, file_name, size_bytes FROM materials WHERE course_id = ? ORDER BY message_id',
        courseId
      )
      .map((row) => ({
        id: row.id,
        messageId: row.message_id,
        fileName: row.file_name,
        sizeBytes: row.size_bytes
      }))
  }

  getCoursePeer(courseId: string): CoursePeer {
    const row = this.db.get<{ peer_json: string }>(
      'SELECT peer_json FROM courses WHERE id = ?',
      courseId
    )
    if (!row) throw new Error(`course not found: ${courseId}`)
    return JSON.parse(row.peer_json) as CoursePeer
  }

  /** Do nó mais fundo da aula até o módulo; vazio para aula sem módulo. */
  lessonPath(lessonId: string): { courseId: string; nodeIds: string[] } {
    const lesson = this.db.get<{ course_id: string; node_id: string | null }>(
      'SELECT course_id, node_id FROM lessons WHERE id = ?',
      lessonId
    )
    if (!lesson) throw new Error(`lesson not found: ${lessonId}`)
    const nodeIds: string[] = []
    let current = lesson.node_id
    while (current) {
      nodeIds.push(current)
      current =
        this.db.get<{ parent_id: string | null }>(
          'SELECT parent_id FROM nodes WHERE id = ?',
          current
        )?.parent_id ?? null
    }
    return { courseId: lesson.course_id, nodeIds }
  }

  /** Um módulo ou seção e os ids de todas as suas aulas, seções incluídas. */
  getNode(nodeId: string): CatalogNode {
    const row = this.db.get<{ course_id: string }>(
      'SELECT course_id FROM nodes WHERE id = ?',
      nodeId
    )
    if (!row) throw new Error('NODE_NOT_FOUND')
    const structure = this.getCourseStructure(row.course_id)
    const find = (nodes: StructureNode[]): StructureNode | null => {
      for (const node of nodes) {
        const found = node.id === nodeId ? node : find(node.children)
        if (found) return found
      }
      return null
    }
    const node = find(structure.modules)
    if (!node) throw new Error('NODE_NOT_FOUND')
    const lessonIds = (n: StructureNode): string[] => [
      ...n.lessons.map((l) => l.id),
      ...n.children.flatMap(lessonIds)
    ]
    return {
      id: node.id,
      courseId: structure.id,
      courseTitle: structure.title,
      title: node.title,
      number: node.number,
      lessonIds: lessonIds(node)
    }
  }

  getLesson(lessonId: string): CatalogLesson {
    const row = this.db.get<LessonRow>('SELECT * FROM lessons WHERE id = ?', lessonId)
    if (!row) throw new Error(`lesson not found: ${lessonId}`)
    const course = this.db.get<CourseRow>('SELECT * FROM courses WHERE id = ?', row.course_id)
    if (!course) throw new Error(`course not found: ${row.course_id}`)
    return {
      ...toStructureLesson(row),
      courseId: row.course_id,
      peer: JSON.parse(course.peer_json) as CoursePeer,
      messageId: row.message_id,
      sizeBytes: row.size_bytes,
      mimeType: row.mime_type
    }
  }

  setLessonDuration(lessonId: string, durationSec: number): void {
    this.db.run('UPDATE lessons SET duration_sec = ? WHERE id = ?', durationSec, lessonId)
  }

  setCourseSpeed(courseId: string, speed: number): void {
    this.db.run('UPDATE courses SET speed = ? WHERE id = ?', speed, courseId)
  }
}
