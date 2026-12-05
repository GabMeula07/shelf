// Módulo puro (sem React nem DOM): traduz os códigos que chegam pelo IPC.

/**
 * O que a tela oferece além da mensagem: repetir o pedido, recomeçar o login,
 * voltar às credenciais, entrar de novo (sessão caída) ou nada.
 */
export type ErrorAction = 'retry' | 'restart' | 'setup' | 'login' | 'none'

export type ErrorInfo = { message: string; action: ErrorAction }

const OFFLINE: ErrorInfo = {
  message: 'Sem conexão com o Telegram. Verifique sua internet e tente de novo.',
  action: 'retry'
}

const EXPIRED: ErrorInfo = {
  message: 'O código expirou. Peça um novo código.',
  action: 'restart'
}

const GENERIC: ErrorInfo = {
  message: 'Algo deu errado. Verifique sua conexão e tente de novo.',
  action: 'retry'
}

const SESSION_LOST: ErrorInfo = {
  message: 'Sua sessão do Telegram expirou. Entre de novo; seus cursos continuam neste computador.',
  action: 'login'
}

const MESSAGES = new Map<string, ErrorInfo>([
  [
    'NO_SECRET_STORE',
    {
      message:
        'Cofre de senhas do sistema indisponível. Desbloqueie o chaveiro e tente de novo; a sessão não foi salva.',
      action: 'retry'
    }
  ],
  ['TELEGRAM_CONNECT_FAILED', OFFLINE],
  ['TIMEOUT', OFFLINE],
  ['AUTH_KEY_UNREGISTERED', SESSION_LOST],
  ['SESSION_REVOKED', SESSION_LOST],
  ['SESSION_EXPIRED', SESSION_LOST],
  ['USER_DEACTIVATED', SESSION_LOST],
  ['AUTH_KEY_DUPLICATED', SESSION_LOST],
  ['COURSE_NOT_FOUND', { message: 'Este curso não está mais na biblioteca.', action: 'none' }],
  ['LESSON_NOT_FOUND', { message: 'Esta aula não está mais na biblioteca.', action: 'none' }],
  ['OPEN_FAILED', { message: 'O sistema não conseguiu abrir o vídeo baixado.', action: 'retry' }],
  ['NO_VIDEOS', { message: 'Nenhum vídeo encontrado neste chat', action: 'none' }],
  [
    'ALREADY_IMPORTED',
    {
      message: 'Este curso já está na biblioteca. A sincronização de aulas novas chega depois.',
      action: 'none'
    }
  ],
  [
    'DRAFT_NOT_FOUND',
    { message: 'A prévia não está mais disponível. Escolha o chat de novo.', action: 'none' }
  ],
  ['PHONE_CODE_INVALID', { message: 'Código inválido. Confira e digite de novo.', action: 'none' }],
  ['PHONE_CODE_EMPTY', { message: 'Código inválido. Confira e digite de novo.', action: 'none' }],
  ['PHONE_CODE_EXPIRED', EXPIRED],
  ['CODE_NOT_REQUESTED', EXPIRED],
  ['PASSWORD_HASH_INVALID', { message: 'Senha incorreta. Tente de novo.', action: 'none' }],
  [
    'PHONE_NUMBER_INVALID',
    { message: 'Número inválido. Use o formato internacional, com + e o país.', action: 'none' }
  ],
  ['PHONE_NUMBER_BANNED', { message: 'Este número foi bloqueado pelo Telegram.', action: 'none' }],
  [
    'SIGN_UP_REQUIRED',
    {
      message: 'Este número não tem conta no Telegram. Crie a conta no aplicativo oficial.',
      action: 'restart'
    }
  ],
  [
    'FLOOD_WAIT',
    {
      message: 'Muitas tentativas. O Telegram pediu uma pausa; aguarde antes de tentar de novo.',
      action: 'none'
    }
  ],
  [
    'PHONE_PASSWORD_FLOOD',
    {
      message: 'Muitas tentativas. O Telegram pediu uma pausa; aguarde antes de tentar de novo.',
      action: 'none'
    }
  ],
  [
    'INVALID_CREDENTIALS',
    { message: 'Confira o api_id (só números) e o api_hash.', action: 'none' }
  ],
  ['API_ID_INVALID', { message: 'O Telegram recusou o api_id ou o api_hash.', action: 'setup' }],
  ['NOT_CONFIGURED', { message: 'As credenciais da API ainda não foram salvas.', action: 'setup' }]
])

export function describeError(code: string): ErrorInfo {
  return MESSAGES.get(code) ?? GENERIC
}

/** Código de uma rejeição de `window.api` (ver `AppApi`). */
export function errorCode(error: unknown): string {
  return error instanceof Error ? error.message : 'UNKNOWN'
}

/** `+` seguido de 8 a 15 dígitos, ou `null`. */
export function normalizePhone(input: string): string | null {
  const phone = input.replace(/[\s().-]/g, '')
  return /^\+\d{8,15}$/.test(phone) ? phone : null
}
