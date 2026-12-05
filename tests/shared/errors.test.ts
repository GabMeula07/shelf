import { describe, expect, it } from 'vitest'
import { fromInvokeError, toErrorCode } from '../../src/shared/errors'

describe('toErrorCode', () => {
  it('keeps codes thrown by the app', () => {
    expect(toErrorCode(new Error('NO_VIDEOS'))).toBe('NO_VIDEOS')
    expect(toErrorCode(new Error('NO_SECRET_STORE'))).toBe('NO_SECRET_STORE')
  })

  it('prefers the Telegram errorMessage of RPC errors', () => {
    const rpc = Object.assign(new Error('400: PHONE_CODE_INVALID (caused by auth.SignIn)'), {
      errorMessage: 'PHONE_CODE_INVALID'
    })
    expect(toErrorCode(rpc)).toBe('PHONE_CODE_INVALID')
  })

  it('names flood waits and missing rows', () => {
    expect(toErrorCode(Object.assign(new Error(), { errorMessage: 'FLOOD' }))).toBe('FLOOD_WAIT')
    expect(toErrorCode(new Error('lesson not found: x'))).toBe('LESSON_NOT_FOUND')
    expect(toErrorCode(new Error('course not found: x'))).toBe('COURSE_NOT_FOUND')
  })

  it('never lets free text through', () => {
    expect(toErrorCode(new Error('failed for +55 11 99999'))).toBe('UNKNOWN')
    expect(toErrorCode('boom')).toBe('UNKNOWN')
    expect(toErrorCode(null)).toBe('UNKNOWN')
  })
})

describe('fromInvokeError', () => {
  it('strips the prefix Electron adds to invoke rejections', () => {
    const wrapped = new Error(
      "Error invoking remote method 'auth:signIn': Error: PHONE_CODE_INVALID"
    )
    expect(fromInvokeError(wrapped).message).toBe('PHONE_CODE_INVALID')
  })

  it('leaves an already clean code alone and hides anything else', () => {
    expect(fromInvokeError(new Error('NO_VIDEOS')).message).toBe('NO_VIDEOS')
    expect(fromInvokeError(new Error("No handler registered for 'x'")).message).toBe('UNKNOWN')
  })
})
