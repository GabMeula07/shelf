// Módulo puro: como o progresso aparece na biblioteca e no curso.
import type { LessonView } from '../../shared/types'

/** Inteiro de 0 a 100, arredondado para baixo; 0 quando não há total. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.min(100, Math.floor((part / total) * 100)) : 0
}

export function lessonState(
  lesson: Pick<LessonView, 'positionSec' | 'durationSec' | 'completed'>
): string {
  const { positionSec, durationSec, completed } = lesson
  if (completed) return 'concluída ✓'
  if (!(positionSec > 0)) return 'não vista'
  // o Telegram nem sempre informa a duração
  if (!(durationSec > 0)) return 'em andamento'
  // começada não é 0% nem 100%
  return `${Math.min(99, Math.max(1, percentOf(positionSec, durationSec)))}% assistido`
}
