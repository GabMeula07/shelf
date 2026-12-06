import { isErrorCode, type ErrorCode } from '../shared/errors'
import { telegramErrorCode } from './modules/telegram'

const MISSING = /^(lesson|course) not found/

/** O código que atravessa o IPC: sempre um código publicado em `shared/errors`. */
export function ipcErrorCode(error: unknown): ErrorCode {
  const translated = telegramErrorCode(error)
  if (translated) return translated
  const { errorMessage, message } = (error ?? {}) as { errorMessage?: unknown; message?: unknown }
  const missing = typeof message === 'string' && MISSING.exec(message)
  if (missing) return missing[1] === 'lesson' ? 'LESSON_NOT_FOUND' : 'COURSE_NOT_FOUND'
  for (const candidate of [errorMessage, message]) {
    if (typeof candidate === 'string' && isErrorCode(candidate)) return candidate
  }
  return 'UNKNOWN'
}
