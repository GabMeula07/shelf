// Módulo puro (sem React nem DOM): traduz os códigos que chegam pelo IPC.

import {
  ERROR_ACTIONS,
  isErrorCode,
  type ErrorAction,
  type ErrorCode
} from '../../../shared/errors'

export type { ErrorAction }

export type ErrorInfo = { message: string; action: ErrorAction }

const GENERIC = 'Algo deu errado. Verifique sua conexão e tente de novo.'
const FLOOD = 'Muitas tentativas. O Telegram pediu uma pausa; aguarde antes de tentar de novo.'

// A ação de cada código vem do main (ERROR_ACTIONS); aqui só o texto.
const MESSAGES: Record<ErrorCode, string> = {
  OFFLINE: 'Sem conexão com o Telegram. Verifique sua internet e tente de novo.',
  SESSION_LOST:
    'Sua sessão do Telegram expirou. Entre de novo; seus cursos continuam neste computador.',
  CODE_EXPIRED: 'O código expirou. Peça um novo código.',
  CODE_INVALID: 'Código inválido. Confira e digite de novo.',
  TELEGRAM_BUSY: FLOOD,
  NO_SECRET_STORE:
    'Cofre de senhas do sistema indisponível. Desbloqueie o chaveiro e tente de novo; a sessão não foi salva.',
  PASSWORD_HASH_INVALID: 'Senha incorreta. Tente de novo.',
  PHONE_NUMBER_INVALID: 'Número inválido. Use o formato internacional, com + e o país.',
  PHONE_NUMBER_BANNED: 'Este número foi bloqueado pelo Telegram.',
  INVALID_CREDENTIALS: 'Confira o api_id (só números) e o api_hash.',
  SIGN_UP_REQUIRED: 'Este número não tem conta no Telegram. Crie a conta no aplicativo oficial.',
  API_ID_INVALID: 'O Telegram recusou o api_id ou o api_hash.',
  NOT_CONFIGURED: 'As credenciais da API ainda não foram salvas.',
  COURSE_NOT_FOUND: 'Este curso não está mais na biblioteca.',
  LESSON_NOT_FOUND: 'Esta aula não está mais na biblioteca.',
  NO_VIDEOS: 'Nenhum vídeo encontrado neste chat',
  ALREADY_IMPORTED:
    'Este curso já está na biblioteca. A sincronização de aulas novas chega depois.',
  DRAFT_NOT_FOUND: 'A prévia não está mais disponível. Escolha o chat de novo.',
  OPEN_FAILED: 'O sistema não conseguiu abrir o vídeo baixado.',
  INVALID_MOVE: 'Não dá para mover isso para lá.',
  INVALID_TITLE: 'O título não pode ficar vazio nem passar de 200 caracteres.',
  NODE_NOT_FOUND: 'Este item não está mais no curso.',
  INVALID_CACHE_LIMIT: 'Use um limite de pelo menos 1 GB. O limite anterior continua valendo.',
  MATERIAL_NOT_FOUND: 'Este material não está mais no curso.',
  CANCELLED: GENERIC,
  UNKNOWN: GENERIC
}

export function describeError(code: string): ErrorInfo {
  const known: ErrorCode = isErrorCode(code) ? code : 'UNKNOWN'
  return { message: MESSAGES[known], action: ERROR_ACTIONS[known] }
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
