// Só códigos cruzam o IPC: texto livre poderia carregar dados pessoais e a UI não o traduz.

/**
 * O que a tela oferece além da mensagem: repetir o pedido, recomeçar o login,
 * voltar às credenciais, entrar de novo (sessão caída) ou nada.
 */
export type ErrorAction = 'retry' | 'restart' | 'setup' | 'login' | 'none'

/** Os códigos que o main publica, cada um com a ação que a tela oferece. */
export const ERROR_ACTIONS = {
  OFFLINE: 'retry',
  SESSION_LOST: 'login',
  CODE_EXPIRED: 'restart',
  CODE_INVALID: 'none',
  TELEGRAM_BUSY: 'none',
  NO_SECRET_STORE: 'retry',
  PASSWORD_HASH_INVALID: 'none',
  PHONE_NUMBER_INVALID: 'none',
  PHONE_NUMBER_BANNED: 'none',
  INVALID_CREDENTIALS: 'none',
  SIGN_UP_REQUIRED: 'restart',
  API_ID_INVALID: 'setup',
  NOT_CONFIGURED: 'setup',
  COURSE_NOT_FOUND: 'none',
  LESSON_NOT_FOUND: 'none',
  NO_VIDEOS: 'none',
  ALREADY_IMPORTED: 'none',
  DRAFT_NOT_FOUND: 'none',
  OPEN_FAILED: 'retry',
  INVALID_MOVE: 'none',
  INVALID_TITLE: 'none',
  NODE_NOT_FOUND: 'none',
  INVALID_CACHE_LIMIT: 'none',
  MATERIAL_NOT_FOUND: 'none',
  /** A análise foi interrompida a pedido; a tela não mostra este. */
  CANCELLED: 'retry',
  UNKNOWN: 'retry'
} as const satisfies Record<string, ErrorAction>

export type ErrorCode = keyof typeof ERROR_ACTIONS

export function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERROR_ACTIONS, code)
}

const INVOKE_PREFIX = /^Error invoking remote method '[^']*': (?:\w*Error: )?/

/** O código de uma rejeição do `ipcRenderer.invoke`; o que não for publicado vira `UNKNOWN`. */
export function fromInvokeError(error: unknown): Error {
  const message = error instanceof Error ? error.message.replace(INVOKE_PREFIX, '') : ''
  return new Error(isErrorCode(message) ? message : 'UNKNOWN')
}
