// Módulo puro: o texto do progresso de uma aula. Os números chegam prontos do main.
import type { LessonView } from '../../shared/types'

export function lessonLabel(lesson: Pick<LessonView, 'status' | 'watchedPercent'>): string {
  if (lesson.status === 'completed') return 'concluída ✓'
  if (lesson.status === 'not-started') return 'não vista'
  return lesson.watchedPercent === null ? 'em andamento' : `${lesson.watchedPercent}% assistido`
}
