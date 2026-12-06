import { describe, expect, it } from 'vitest'
import { hasSecureStorage } from '../../../../src/main/modules/identity/secure-storage'

describe('hasSecureStorage', () => {
  it.each([
    ['linux', true, 'gnome_libsecret', true],
    ['linux', true, 'kwallet6', true],
    ['linux', true, 'basic_text', false],
    ['linux', true, 'unknown', false],
    ['linux', false, 'gnome_libsecret', false],
    ['win32', true, '', true],
    ['win32', false, '', false]
  ] as const)('%s available=%s backend=%s -> %s', (platform, available, backend, expected) => {
    expect(hasSecureStorage(platform, available, backend)).toBe(expected)
  })
})
