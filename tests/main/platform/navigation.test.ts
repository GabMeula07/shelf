import { describe, expect, it } from 'vitest'
import { isAppUrl, isExternalUrlAllowed } from '../../../src/main/platform/navigation'

describe('isExternalUrlAllowed', () => {
  it('allows only https', () => {
    expect(isExternalUrlAllowed('https://my.telegram.org/apps')).toBe(true)
    for (const url of [
      'http://example.com',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'data:text/html,x',
      'tg://resolve?domain=x',
      'smb://host/share',
      '//example.com',
      'not a url',
      ''
    ]) {
      expect(isExternalUrlAllowed(url), url).toBe(false)
    }
  })
})

describe('isAppUrl', () => {
  const file = 'file:///opt/app/out/renderer/index.html'

  it('accepts only the app page itself in production', () => {
    expect(isAppUrl(file, file)).toBe(true)
    expect(isAppUrl(`${file}#/x`, file)).toBe(true)
    expect(isAppUrl('file:///etc/passwd', file)).toBe(false)
    expect(isAppUrl('https://example.com', file)).toBe(false)
  })

  it('accepts the dev server origin only', () => {
    const dev = 'http://localhost:5173'
    expect(isAppUrl('http://localhost:5173/', dev)).toBe(true)
    expect(isAppUrl('http://localhost:5174/', dev)).toBe(false)
    expect(isAppUrl('http://localhost.evil.com:5173/', dev)).toBe(false)
    expect(isAppUrl('garbage', dev)).toBe(false)
  })
})
