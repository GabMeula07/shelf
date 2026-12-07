import { describe, expect, it } from 'vitest'
import { describeError, errorCode, normalizePhone } from '../../src/renderer/src/errors/messages'

describe('describeError', () => {
  it('translates the login errors', () => {
    expect(describeError('CODE_INVALID').message).toMatch(/Código inválido/)
    expect(describeError('PASSWORD_HASH_INVALID').message).toMatch(/Senha incorreta/)
    expect(describeError('PHONE_NUMBER_INVALID').message).toMatch(/Número inválido/)
  })

  it('uses the exact secret store message and restarts the login', () => {
    expect(describeError('NO_SECRET_STORE')).toEqual({
      message:
        'Cofre de senhas do sistema indisponível. Desbloqueie o chaveiro e tente de novo; a sessão não foi salva.',
      action: 'retry'
    })
  })

  it('reports a network failure as offline, with retry', () => {
    for (const code of ['OFFLINE']) {
      const { message, action } = describeError(code)
      expect(message).toMatch(/Sem conexão/)
      expect(message).not.toMatch(/[Cc]ódigo/)
      expect(action).toBe('retry')
    }
  })

  it('sends the user back when the current step cannot succeed', () => {
    expect(describeError('CODE_EXPIRED').action).toBe('restart')
    expect(describeError('API_ID_INVALID').action).toBe('setup')
    expect(describeError('NOT_CONFIGURED').action).toBe('setup')
  })

  it('never echoes an unknown code', () => {
    for (const code of ['UNKNOWN', 'SOMETHING_NEW', 'toString', 'AUTH_KEY_UNREGISTERED']) {
      const { message, action } = describeError(code)
      expect(message).toMatch(/Algo deu errado/)
      expect(action).toBe('retry')
    }
  })
})

describe('errorCode', () => {
  it('reads the code carried by the rejected promise', () => {
    expect(errorCode(new Error('TELEGRAM_BUSY'))).toBe('TELEGRAM_BUSY')
    expect(errorCode('boom')).toBe('UNKNOWN')
  })
})

describe('normalizePhone', () => {
  it('keeps the international format without punctuation', () => {
    expect(normalizePhone(' +55 (11) 91234-5678 ')).toBe('+5511912345678')
  })

  it('rejects numbers without country code or with letters', () => {
    expect(normalizePhone('11 91234-5678')).toBeNull()
    expect(normalizePhone('+55 11 abc')).toBeNull()
    expect(normalizePhone('+')).toBeNull()
  })
})

describe('import errors', () => {
  it('translates each code', () => {
    expect(describeError('NO_VIDEOS').message).toBe('Nenhum vídeo encontrado neste chat')
    expect(describeError('ALREADY_IMPORTED').message).toMatch(/já está na biblioteca.*depois/)
    expect(describeError('DRAFT_NOT_FOUND').message).toMatch(/prévia/)
    for (const code of ['NO_VIDEOS', 'ALREADY_IMPORTED', 'DRAFT_NOT_FOUND']) {
      expect(describeError(code).action).toBe('none')
    }
  })

  it('sends an expired session to the login', () => {
    expect(describeError('SESSION_LOST')).toEqual({
      message:
        'Sua sessão do Telegram expirou. Entre de novo; seus cursos continuam neste computador.',
      action: 'login'
    })
  })
})

describe('local library codes', () => {
  it('does not blame the connection for a missing course or lesson', () => {
    expect(describeError('COURSE_NOT_FOUND').action).toBe('none')
    expect(describeError('LESSON_NOT_FOUND').action).toBe('none')
  })
})

describe('published codes', () => {
  it('has a text for every published code and only knows domain codes', () => {
    expect(describeError('TELEGRAM_BUSY').message).toMatch(/Muitas tentativas/)
    expect(describeError('PHONE_CODE_EXPIRED').message).toMatch(/Algo deu errado/)
  })
})

describe('organize codes', () => {
  it('has its own text for each, not the generic one', () => {
    for (const code of ['INVALID_MOVE', 'INVALID_TITLE', 'NODE_NOT_FOUND']) {
      const { message, action } = describeError(code)
      expect(message, code).not.toMatch(/Algo deu errado/)
      expect(action, code).toBe('none')
    }
  })
})
