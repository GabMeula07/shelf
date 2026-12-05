import { describe, expect, it } from 'vitest'
import { describeError, errorCode, normalizePhone } from '../../src/renderer/src/errors/messages'

describe('describeError', () => {
  it('translates the login errors', () => {
    expect(describeError('PHONE_CODE_INVALID').message).toMatch(/Código inválido/)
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
    for (const code of ['TELEGRAM_CONNECT_FAILED', 'TIMEOUT']) {
      const { message, action } = describeError(code)
      expect(message).toMatch(/Sem conexão/)
      expect(message).not.toMatch(/[Cc]ódigo/)
      expect(action).toBe('retry')
    }
  })

  it('sends the user back when the current step cannot succeed', () => {
    expect(describeError('PHONE_CODE_EXPIRED').action).toBe('restart')
    expect(describeError('CODE_NOT_REQUESTED').action).toBe('restart')
    expect(describeError('API_ID_INVALID').action).toBe('setup')
    expect(describeError('NOT_CONFIGURED').action).toBe('setup')
  })

  it('never echoes an unknown code', () => {
    for (const code of ['UNKNOWN', 'SOMETHING_NEW', 'toString']) {
      const { message, action } = describeError(code)
      expect(message).toMatch(/Algo deu errado/)
      expect(action).toBe('retry')
    }
  })
})

describe('errorCode', () => {
  it('reads the code carried by the rejected promise', () => {
    expect(errorCode(new Error('FLOOD_WAIT'))).toBe('FLOOD_WAIT')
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
