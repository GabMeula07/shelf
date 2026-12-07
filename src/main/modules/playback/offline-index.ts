import type { Db } from '../../platform/db/database'

/** Quais aulas cada módulo disponível offline fixa no cache (tabela `offline_lessons`). */
export class OfflineIndex {
  constructor(private readonly db: Db) {}

  add(nodeId: string, lessonIds: string[]): void {
    this.db.transaction(() => {
      // o módulo é refeito: aulas que saíram dele deixam de contar
      this.db.run('DELETE FROM offline_lessons WHERE node_id = ?', nodeId)
      for (const lessonId of lessonIds) {
        this.db.run(
          'INSERT INTO offline_lessons (node_id, lesson_id) VALUES (?, ?)',
          nodeId,
          lessonId
        )
      }
    })
  }

  has(nodeId: string): boolean {
    return !!this.db.get('SELECT 1 AS x FROM offline_lessons WHERE node_id = ? LIMIT 1', nodeId)
  }

  nodes(): string[] {
    return this.db
      .all<{ node_id: string }>('SELECT DISTINCT node_id FROM offline_lessons ORDER BY rowid')
      .map((row) => row.node_id)
  }

  lessonsOf(nodeId: string): string[] {
    return this.db
      .all<{ lesson_id: string }>(
        'SELECT lesson_id FROM offline_lessons WHERE node_id = ? ORDER BY rowid',
        nodeId
      )
      .map((row) => row.lesson_id)
  }

  /** Aulas fixadas por algum módulo: não saem pelo limite e não contam nele. */
  pinned(): Set<string> {
    return new Set(
      this.db
        .all<{ lesson_id: string }>('SELECT lesson_id FROM offline_lessons')
        .map((r) => r.lesson_id)
    )
  }

  /** Solta o módulo e devolve as aulas que nenhum outro módulo fixa mais. */
  remove(nodeId: string): string[] {
    const lessonIds = this.lessonsOf(nodeId)
    this.db.run('DELETE FROM offline_lessons WHERE node_id = ?', nodeId)
    const still = this.pinned()
    return lessonIds.filter((id) => !still.has(id))
  }
}
