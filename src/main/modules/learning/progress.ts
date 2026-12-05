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
