import { randomUUID } from 'node:crypto'
import type { Db } from '../../platform/db/database'
import { normalizeTitle } from '../../../shared/titles'

/**
 * As edições do usuário em Organizar curso. Cada comando valida antes de gravar e roda numa
 * transação; o que o usuário mexeu fica marcado em `title_locked` / `position_locked`.
 */
export class CourseOrganizer {
  constructor(private readonly db: Db) {}

  renameCourse(courseId: string, title: string): void {
    const clean = this.title(title)
    this.db.run('UPDATE courses SET title = ? WHERE id = ?', clean, courseId)
  }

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

  /**
   * Leva a aula para `nodeId` (`null` = "Sem módulo") na posição `position`, contada na lista de
   * destino antes de a aula sair dela. Posição fora da faixa é limitada às pontas.
   */
  moveLesson(lessonId: string, nodeId: string | null, position: number): void {
    const lesson = this.db.get<{ course_id: string; node_id: string | null }>(
      'SELECT course_id, node_id FROM lessons WHERE id = ?',
      lessonId
    )
    if (!lesson) throw new Error(`lesson not found: ${lessonId}`)
    if (nodeId !== null) this.requireSameCourse(nodeId, lesson.course_id)
    this.db.transaction(() => {
      if (lesson.node_id !== nodeId) {
        this.writeLessonOrder(
          lesson.node_id,
          this.lessonIds(lesson.course_id, lesson.node_id).filter((id) => id !== lessonId)
        )
      }
      this.writeLessonOrder(
        nodeId,
        placed(this.lessonIds(lesson.course_id, nodeId), lessonId, position)
      )
      this.db.run('UPDATE lessons SET position_locked = 1 WHERE id = ?', lessonId)
    })
  }

  /**
   * Leva o nó para `parentId` (`null` = raiz). Na raiz ele é módulo; dentro de um módulo, seção.
   * Só há dois níveis: não cabe dentro de seção nem módulo que já tem seções dentro de outro.
   */
  moveNode(nodeId: string, parentId: string | null, position: number): void {
    const node = this.db.get<{ course_id: string; parent_id: string | null }>(
      'SELECT course_id, parent_id FROM nodes WHERE id = ?',
      nodeId
    )
    if (!node) throw new Error('NODE_NOT_FOUND')
    if (parentId !== null) {
      const parent = this.requireSameCourse(parentId, node.course_id)
      const hasChildren = this.db.get('SELECT 1 FROM nodes WHERE parent_id = ?', nodeId)
      if (parentId === nodeId || parent.parent_id !== null || hasChildren) {
        throw new Error('INVALID_MOVE')
      }
    }
    this.db.transaction(() => {
      if (node.parent_id !== parentId) {
        this.writeNodeOrder(
          node.parent_id,
          this.nodeIds(node.course_id, node.parent_id).filter((id) => id !== nodeId)
        )
      }
      this.db.run(
        'UPDATE nodes SET kind = ?, position_locked = 1 WHERE id = ?',
        parentId === null ? 'module' : 'section',
        nodeId
      )
      this.writeNodeOrder(
        parentId,
        placed(this.nodeIds(node.course_id, parentId), nodeId, position)
      )
    })
  }

  /**
   * Apaga um módulo sem perder aula: as aulas diretas vão para o fim de "Sem módulo" e as seções
   * viram módulos, no lugar dele.
   */
  deleteModule(nodeId: string): void {
    const node = this.db.get<{ course_id: string; parent_id: string | null; kind: string }>(
      'SELECT course_id, parent_id, kind FROM nodes WHERE id = ?',
      nodeId
    )
    if (!node) throw new Error('NODE_NOT_FOUND')
    if (node.kind !== 'module') throw new Error('INVALID_MOVE')
    this.db.transaction(() => {
      const sections = this.nodeIds(node.course_id, nodeId)
      const roots = this.nodeIds(node.course_id, null)
      roots.splice(roots.indexOf(nodeId), 1, ...sections)
      this.db.run('UPDATE nodes SET parent_id = NULL WHERE parent_id = ?', nodeId)
      for (const id of sections) {
        this.db.run("UPDATE nodes SET kind = 'module', position_locked = 1 WHERE id = ?", id)
      }
      this.writeNodeOrder(null, roots)

      const direct = this.lessonIds(node.course_id, nodeId)
      const loose = this.lessonIds(node.course_id, null)
      this.db.run(
        'UPDATE lessons SET node_id = NULL, position_locked = 1 WHERE node_id = ?',
        nodeId
      )
      this.writeLessonOrder(null, [...loose, ...direct])
      this.db.run('DELETE FROM nodes WHERE id = ?', nodeId)
    })
  }

  private requireSameCourse(nodeId: string, courseId: string): { parent_id: string | null } {
    const node = this.db.get<{ course_id: string; parent_id: string | null }>(
      'SELECT course_id, parent_id FROM nodes WHERE id = ?',
      nodeId
    )
    if (!node) throw new Error('NODE_NOT_FOUND')
    if (node.course_id !== courseId) throw new Error('INVALID_MOVE')
    return node
  }

  private lessonIds(courseId: string, nodeId: string | null): string[] {
    return this.db
      .all<{ id: string }>(
        'SELECT id FROM lessons WHERE course_id = ? AND node_id IS ? ORDER BY ord, rowid',
        courseId,
        nodeId
      )
      .map((row) => row.id)
  }

  private nodeIds(courseId: string, parentId: string | null): string[] {
    return this.db
      .all<{ id: string }>(
        'SELECT id FROM nodes WHERE course_id = ? AND parent_id IS ? ORDER BY ord, rowid',
        courseId,
        parentId
      )
      .map((row) => row.id)
  }

  // regrava pai e ord de cada irmão, sem buracos
  private writeLessonOrder(nodeId: string | null, ids: string[]): void {
    ids.forEach((id, ord) =>
      this.db.run('UPDATE lessons SET node_id = ?, ord = ? WHERE id = ?', nodeId, ord, id)
    )
  }

  private writeNodeOrder(parentId: string | null, ids: string[]): void {
    ids.forEach((id, ord) =>
      this.db.run('UPDATE nodes SET parent_id = ?, ord = ? WHERE id = ?', parentId, ord, id)
    )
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

/** `ids` com `id` na posição `position` (contada antes de ele sair da lista), limitada às pontas. */
function placed(ids: string[], id: string, position: number): string[] {
  const list = [...ids]
  let at = Math.min(Math.max(Math.trunc(position) || 0, 0), list.length)
  const was = list.indexOf(id)
  if (was >= 0) {
    list.splice(was, 1)
    if (was < at) at -= 1
  }
  list.splice(at, 0, id)
  return list
}
