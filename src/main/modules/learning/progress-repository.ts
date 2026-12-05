import type { Db } from '../../platform/db/database'

export type LessonProgress = {
  positionSec: number
  completed: boolean
  lastWatchedAt: number | null
}

type ProgressRow = {
  lesson_id: string
  position_sec: number
  completed: number
  last_watched_at: number | null
}

// SQLite caps bound parameters per statement
const CHUNK = 500

export class ProgressRepository {
  constructor(private readonly db: Db) {}

  forLessons(lessonIds: string[]): Map<string, LessonProgress> {
    const found = new Map<string, LessonProgress>()
    for (let i = 0; i < lessonIds.length; i += CHUNK) {
      const ids = lessonIds.slice(i, i + CHUNK)
      const rows = this.db.all<ProgressRow>(
        `SELECT lesson_id, position_sec, completed, last_watched_at
         FROM progress WHERE lesson_id IN (${ids.map(() => '?').join(',')})`,
        ...ids
      )
      for (const row of rows) {
        found.set(row.lesson_id, {
          positionSec: row.position_sec,
          completed: row.completed === 1,
          lastWatchedAt: row.last_watched_at
        })
      }
    }
    return found
  }

  record(lessonId: string, positionSec: number, completed: boolean, now: number): void {
    this.db.run(
      `INSERT INTO progress (lesson_id, position_sec, completed, completed_at, last_watched_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (lesson_id) DO UPDATE SET
         position_sec = excluded.position_sec,
         completed = excluded.completed,
         completed_at = COALESCE(progress.completed_at, excluded.completed_at),
         last_watched_at = excluded.last_watched_at`,
      lessonId,
      positionSec,
      Number(completed),
      completed ? now : null,
      now
    )
  }

  // marking by hand is not watching: last_watched_at stays as it is
  mark(lessonId: string, completed: boolean, now: number): void {
    this.db.run(
      `INSERT INTO progress (lesson_id, position_sec, completed, completed_at)
       VALUES (?, 0, ?, ?)
       ON CONFLICT (lesson_id) DO UPDATE SET
         completed = excluded.completed,
         completed_at = excluded.completed_at`,
      lessonId,
      Number(completed),
      completed ? now : null
    )
  }
}
