// Só códigos cruzam o IPC: texto livre poderia carregar dados pessoais e a UI não o traduz.
const CODE = /^[A-Z][A-Z0-9_]+$/
const INVOKE_PREFIX = /^Error invoking remote method '[^']*': (?:\w*Error: )?/

export function toErrorCode(error: unknown): string {
  const { errorMessage, message } = (error ?? {}) as { errorMessage?: unknown; message?: unknown }
  // O FloodWaitError do GramJS traz "FLOOD".
  if (errorMessage === 'FLOOD') return 'FLOOD_WAIT'
  for (const candidate of [errorMessage, message]) {
    if (typeof candidate === 'string' && CODE.test(candidate)) return candidate
  }
  const missing = typeof message === 'string' && /^(lesson|course) not found/.exec(message)
  return missing ? `${missing[1].toUpperCase()}_NOT_FOUND` : 'UNKNOWN'
}

export function fromInvokeError(error: unknown): Error {
  const message = error instanceof Error ? error.message : ''
  return new Error(toErrorCode({ message: message.replace(INVOKE_PREFIX, '') }))
}
