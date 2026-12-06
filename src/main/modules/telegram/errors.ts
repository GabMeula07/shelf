import type { ErrorCode } from '../../../shared/errors'

// Códigos do Telegram (e da própria conexão) que viram um código de domínio.
const RAW_TO_DOMAIN: Record<string, ErrorCode> = {
  TELEGRAM_CONNECT_FAILED: 'OFFLINE',
  TIMEOUT: 'OFFLINE',
  AUTH_KEY_UNREGISTERED: 'SESSION_LOST',
  SESSION_REVOKED: 'SESSION_LOST',
  SESSION_EXPIRED: 'SESSION_LOST',
  USER_DEACTIVATED: 'SESSION_LOST',
  AUTH_KEY_DUPLICATED: 'SESSION_LOST',
  PHONE_CODE_EXPIRED: 'CODE_EXPIRED',
  CODE_NOT_REQUESTED: 'CODE_EXPIRED',
  PHONE_CODE_INVALID: 'CODE_INVALID',
  PHONE_CODE_EMPTY: 'CODE_INVALID',
  // o FloodWaitError do GramJS traz "FLOOD"
  FLOOD: 'TELEGRAM_BUSY',
  FLOOD_WAIT: 'TELEGRAM_BUSY',
  PHONE_PASSWORD_FLOOD: 'TELEGRAM_BUSY'
}

/** Erros do Telegram em código de domínio; `null` deixa o mapeamento genérico decidir. */
export function telegramErrorCode(error: unknown): ErrorCode | null {
  const { errorMessage, message } = (error ?? {}) as { errorMessage?: unknown; message?: unknown }
  for (const candidate of [errorMessage, message]) {
    if (typeof candidate === 'string' && Object.hasOwn(RAW_TO_DOMAIN, candidate)) {
      return RAW_TO_DOMAIN[candidate]
    }
  }
  return null
}
