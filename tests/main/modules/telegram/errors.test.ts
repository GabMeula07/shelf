import { describe, expect, it } from 'vitest'
import { telegramErrorCode } from '../../../../src/main/modules/telegram/errors'

describe('telegramErrorCode', () => {
  it.each([
    ['TELEGRAM_CONNECT_FAILED', 'OFFLINE'],
    ['TIMEOUT', 'OFFLINE'],
    ['AUTH_KEY_UNREGISTERED', 'SESSION_LOST'],
    ['SESSION_REVOKED', 'SESSION_LOST'],
    ['SESSION_EXPIRED', 'SESSION_LOST'],
    ['USER_DEACTIVATED', 'SESSION_LOST'],
    ['AUTH_KEY_DUPLICATED', 'SESSION_LOST'],
    ['PHONE_CODE_EXPIRED', 'CODE_EXPIRED'],
    ['CODE_NOT_REQUESTED', 'CODE_EXPIRED'],
    ['PHONE_CODE_INVALID', 'CODE_INVALID'],
    ['PHONE_CODE_EMPTY', 'CODE_INVALID'],
    ['FLOOD_WAIT', 'TELEGRAM_BUSY'],
    ['PHONE_PASSWORD_FLOOD', 'TELEGRAM_BUSY']
  ])('%s vira %s', (raw, domain) => {
    expect(telegramErrorCode(new Error(raw))).toBe(domain)
    expect(telegramErrorCode({ errorMessage: raw, message: `400: ${raw} (caused by x)` })).toBe(
      domain
    )
  })

  it('names the GramJS flood wait', () => {
    expect(telegramErrorCode({ errorMessage: 'FLOOD', seconds: 5 })).toBe('TELEGRAM_BUSY')
  })

  it('leaves other errors to the generic mapping', () => {
    expect(telegramErrorCode(new Error('NO_VIDEOS'))).toBeNull()
    expect(telegramErrorCode(new Error('CHANNEL_PRIVATE'))).toBeNull()
    expect(telegramErrorCode(null)).toBeNull()
  })
})
