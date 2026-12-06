import { describe, expect, it } from 'vitest'
import { ERROR_ACTIONS, fromInvokeError, isErrorCode } from '../../src/shared/errors'

describe('ERROR_ACTIONS', () => {
  it('gives every published code one of the screen actions', () => {
    for (const action of Object.values(ERROR_ACTIONS)) {
      expect(['retry', 'restart', 'setup', 'login', 'none']).toContain(action)
    }
  })

  it('publishes domain codes, not Telegram ones', () => {
    expect(ERROR_ACTIONS.SESSION_LOST).toBe('login')
    expect(ERROR_ACTIONS.OFFLINE).toBe('retry')
    expect(ERROR_ACTIONS.CODE_EXPIRED).toBe('restart')
    expect(ERROR_ACTIONS.API_ID_INVALID).toBe('setup')
    expect(isErrorCode('AUTH_KEY_UNREGISTERED')).toBe(false)
    expect(isErrorCode('toString')).toBe(false)
    expect(isErrorCode('UNKNOWN')).toBe(true)
  })
})

describe('fromInvokeError', () => {
  it('strips the prefix Electron adds to invoke rejections', () => {
    const wrapped = new Error("Error invoking remote method 'auth:signIn': Error: CODE_INVALID")
    expect(fromInvokeError(wrapped).message).toBe('CODE_INVALID')
  })

  it('leaves an already clean code alone and hides anything else', () => {
    expect(fromInvokeError(new Error('NO_VIDEOS')).message).toBe('NO_VIDEOS')
    expect(fromInvokeError(new Error("No handler registered for 'x'")).message).toBe('UNKNOWN')
  })

  it('lets only published codes through', () => {
    expect(fromInvokeError(new Error('CHANNEL_PRIVATE')).message).toBe('UNKNOWN')
  })
})
