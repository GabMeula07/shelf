import { describe, expect, it } from 'vitest'
import { ipcErrorCode } from '../../src/main/ipc-errors'
import { describeError } from '../../src/renderer/src/errors/messages'
import { fromInvokeError } from '../../src/shared/errors'

// Caracterização: o texto e o botão que o usuário via em 4c2ec19, por código que chegava ao main.
const OFFLINE = {
  message: 'Sem conexão com o Telegram. Verifique sua internet e tente de novo.',
  action: 'retry'
}
const EXPIRED = { message: 'O código expirou. Peça um novo código.', action: 'restart' }
const GENERIC = {
  message: 'Algo deu errado. Verifique sua conexão e tente de novo.',
  action: 'retry'
}
const SESSION_LOST = {
  message: 'Sua sessão do Telegram expirou. Entre de novo; seus cursos continuam neste computador.',
  action: 'login'
}
const CODE_INVALID = { message: 'Código inválido. Confira e digite de novo.', action: 'none' }
const FLOOD = {
  message: 'Muitas tentativas. O Telegram pediu uma pausa; aguarde antes de tentar de novo.',
  action: 'none'
}

const EXPECTED: Record<string, { message: string; action: string }> = {
  NO_SECRET_STORE: {
    message:
      'Cofre de senhas do sistema indisponível. Desbloqueie o chaveiro e tente de novo; a sessão não foi salva.',
    action: 'retry'
  },
  TELEGRAM_CONNECT_FAILED: OFFLINE,
  TIMEOUT: OFFLINE,
  AUTH_KEY_UNREGISTERED: SESSION_LOST,
  SESSION_REVOKED: SESSION_LOST,
  SESSION_EXPIRED: SESSION_LOST,
  USER_DEACTIVATED: SESSION_LOST,
  AUTH_KEY_DUPLICATED: SESSION_LOST,
  COURSE_NOT_FOUND: { message: 'Este curso não está mais na biblioteca.', action: 'none' },
  LESSON_NOT_FOUND: { message: 'Esta aula não está mais na biblioteca.', action: 'none' },
  OPEN_FAILED: { message: 'O sistema não conseguiu abrir o vídeo baixado.', action: 'retry' },
  NO_VIDEOS: { message: 'Nenhum vídeo encontrado neste chat', action: 'none' },
  ALREADY_IMPORTED: {
    message: 'Este curso já está na biblioteca. A sincronização de aulas novas chega depois.',
    action: 'none'
  },
  DRAFT_NOT_FOUND: {
    message: 'A prévia não está mais disponível. Escolha o chat de novo.',
    action: 'none'
  },
  PHONE_CODE_INVALID: CODE_INVALID,
  PHONE_CODE_EMPTY: CODE_INVALID,
  PHONE_CODE_EXPIRED: EXPIRED,
  CODE_NOT_REQUESTED: EXPIRED,
  PASSWORD_HASH_INVALID: { message: 'Senha incorreta. Tente de novo.', action: 'none' },
  PHONE_NUMBER_INVALID: {
    message: 'Número inválido. Use o formato internacional, com + e o país.',
    action: 'none'
  },
  PHONE_NUMBER_BANNED: { message: 'Este número foi bloqueado pelo Telegram.', action: 'none' },
  SIGN_UP_REQUIRED: {
    message: 'Este número não tem conta no Telegram. Crie a conta no aplicativo oficial.',
    action: 'restart'
  },
  FLOOD_WAIT: FLOOD,
  PHONE_PASSWORD_FLOOD: FLOOD,
  INVALID_CREDENTIALS: { message: 'Confira o api_id (só números) e o api_hash.', action: 'none' },
  API_ID_INVALID: { message: 'O Telegram recusou o api_id ou o api_hash.', action: 'setup' },
  NOT_CONFIGURED: { message: 'As credenciais da API ainda não foram salvas.', action: 'setup' }
}

/** Do erro lançado no main até o que a tela mostra, passando pelo IPC e pelo preload. */
const pipeline = (error: unknown): { message: string; action: string } =>
  describeError(
    fromInvokeError(new Error(`Error invoking remote method 'x': Error: ${ipcErrorCode(error)}`))
      .message
  )

describe('erro do main até a tela', () => {
  it.each(Object.keys(EXPECTED))('%s mostra o mesmo texto e botão', (code) => {
    expect(pipeline(new Error(code))).toEqual(EXPECTED[code])
  })

  it('reads the GramJS errorMessage, not the long message', () => {
    const rpc = {
      errorMessage: 'PHONE_CODE_INVALID',
      message: '400: PHONE_CODE_INVALID (caused by auth.SignIn)'
    }
    expect(pipeline(rpc)).toEqual(EXPECTED.PHONE_CODE_INVALID)
  })

  it('shows a GramJS flood wait as the flood message', () => {
    expect(pipeline({ errorMessage: 'FLOOD', seconds: 5 })).toEqual(EXPECTED.FLOOD_WAIT)
  })

  it('names a missing lesson', () => {
    expect(pipeline(new Error('lesson not found: x'))).toEqual(EXPECTED.LESSON_NOT_FOUND)
  })

  it.each([
    ['CHANNEL_PRIVATE', new Error('CHANNEL_PRIVATE')],
    ['INVALID_SPEED', new Error('INVALID_SPEED')],
    ['INCOMPLETE_BLOCK', new Error('INCOMPLETE_BLOCK')],
    ['CANCELLED', new Error('CANCELLED')],
    ['texto livre', new Error('falhou para +55 11 9999')],
    ['null', null]
  ])('%s cai no texto genérico', (_, error) => {
    expect(pipeline(error)).toEqual(GENERIC)
  })
})
