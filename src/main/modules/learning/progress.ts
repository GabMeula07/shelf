import type { LessonStatus } from '../../../shared/types'

const COMPLETE_RATIO = 0.9
const FINISHED_RATIO = 0.98

export function applyProgress(
  prevCompleted: boolean,
  positionSec: number,
  durationSec: number
): { positionSec: number; completed: boolean } {
  const reached = durationSec > 0 && positionSec / durationSec >= COMPLETE_RATIO
  return { positionSec, completed: prevCompleted || reached }
}

export function resumeAt(positionSec: number, durationSec: number, completed: boolean): number {
  const finished = durationSec > 0 && positionSec >= FINISHED_RATIO * durationSec
  return completed && finished ? 0 : positionSec
}

/** Inteiro de 0 a 100, arredondado para baixo; 0 quando não há total. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.min(100, Math.floor((part / total) * 100)) : 0
}

export function lessonStatus(positionSec: number, completed: boolean): LessonStatus {
  if (completed) return 'completed'
  return positionSec > 0 ? 'in-progress' : 'not-started'
}

/** Só para aula começada com duração conhecida: começada não é 0% nem 100%. */
export function watchedPercent(
  positionSec: number,
  durationSec: number,
  status: LessonStatus
): number | null {
  // o Telegram nem sempre informa a duração
  if (status !== 'in-progress' || !(durationSec > 0)) return null
  return Math.min(99, Math.max(1, percentOf(positionSec, durationSec)))
}
