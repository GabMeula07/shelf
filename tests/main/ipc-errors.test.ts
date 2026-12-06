import { describe, expect, it } from 'vitest'
import { ipcErrorCode } from '../../src/main/ipc-errors'

describe('ipcErrorCode', () => {
  it('keeps codes the app publishes', () => {
    expect(ipcErrorCode(new Error('NO_VIDEOS'))).toBe('NO_VIDEOS')
    expect(ipcErrorCode(new Error('NO_SECRET_STORE'))).toBe('NO_SECRET_STORE')
  })

  it('translates Telegram errors, preferring the RPC errorMessage', () => {
    const rpc = Object.assign(new Error('400: PHONE_CODE_INVALID (caused by auth.SignIn)'), {
      errorMessage: 'PHONE_CODE_INVALID'
    })
    expect(ipcErrorCode(rpc)).toBe('CODE_INVALID')
    expect(ipcErrorCode(Object.assign(new Error(), { errorMessage: 'FLOOD', seconds: 90 }))).toBe(
      'TELEGRAM_BUSY'
    )
  })

  it('names missing rows', () => {
    expect(ipcErrorCode(new Error('lesson not found: x'))).toBe('LESSON_NOT_FOUND')
    expect(ipcErrorCode(new Error('course not found: x'))).toBe('COURSE_NOT_FOUND')
  })

  it('never lets free text or unpublished codes through', () => {
    expect(ipcErrorCode(new Error('failed for +55 11 99999'))).toBe('UNKNOWN')
    expect(ipcErrorCode(new Error('CHANNEL_PRIVATE'))).toBe('UNKNOWN')
    expect(ipcErrorCode(new Error('INVALID_SPEED'))).toBe('UNKNOWN')
    expect(ipcErrorCode('boom')).toBe('UNKNOWN')
    expect(ipcErrorCode(null)).toBe('UNKNOWN')
  })
})
