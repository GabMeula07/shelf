import { randomUUID } from 'node:crypto'
import type { Db } from '../../platform/db/database'
import { normalizeTitle } from '../../../shared/titles'

/**
 * As edições do usuário em Organizar curso. Cada comando valida antes de gravar e roda numa
 * transação; o que o usuário mexeu fica marcado em `title_locked` / `position_locked`.
 */
export class CourseOrganizer {
  constructor(private readonly db: Db) {}

  renameNode(nodeId: string, title: string): void {
    const clean = this.title(title)
    this.requireNode(nodeId)
    this.db.run('UPDATE nodes SET title = ?, title_locked = 1 WHERE id = ?', clean, nodeId)
  }

  renameLesson(lessonId: string, title: string): void {
    const clean = this.title(title)
    this.requireLesson(lessonId)
    this.db.run('UPDATE lessons SET title = ?, title_locked = 1 WHERE id = ?', clean, lessonId)
  }

  /** Cria o módulo no fim da lista e devolve o id. */
  createModule(courseId: string, title: string): string {
    const clean = this.title(title)
    if (!this.db.get('SELECT 1 FROM courses WHERE id = ?', courseId)) {
      throw new Error(`course not found: ${courseId}`)
    }
    const id = randomUUID()
    this.db.transaction(() => {
      const { n } = this.db.get<{ n: number }>(
        'SELECT COUNT(*) AS n FROM nodes WHERE course_id = ? AND parent_id IS NULL',
        courseId
      ) as { n: number }
      this.db.run(
        `INSERT INTO nodes (id, course_id, parent_id, kind, number, title, ord, title_locked, position_locked)
         VALUES (?, ?, NULL, 'module', NULL, ?, ?, 1, 1)`,
        id,
        courseId,
        clean,
        n
      )
    })
    return id
  }

  private title(raw: string): string {
    const clean = normalizeTitle(raw)
    if (clean === null) throw new Error('INVALID_TITLE')
    return clean
  }

  private requireNode(nodeId: string): void {
    if (!this.db.get('SELECT 1 FROM nodes WHERE id = ?', nodeId)) throw new Error('NODE_NOT_FOUND')
  }

  private requireLesson(lessonId: string): void {
    if (!this.db.get('SELECT 1 FROM lessons WHERE id = ?', lessonId)) {
      throw new Error(`lesson not found: ${lessonId}`)
    }
  }
}
