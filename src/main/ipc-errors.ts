import { toErrorCode } from '../shared/errors'
import { telegramErrorCode } from './modules/telegram'

/** Código que atravessa o IPC: o do módulo telegram, se houver; senão o mapeamento genérico. */
export function ipcErrorCode(error: unknown): string {
  return telegramErrorCode(error) ?? toErrorCode(error)
}
