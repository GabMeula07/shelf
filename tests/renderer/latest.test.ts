import { describe, expect, it } from 'vitest'
import { latest } from '../../src/renderer/src/latest'

describe('latest', () => {
  it('is current right after begin', () => {
    expect(latest().begin()()).toBe(true)
  })

  it('stops being current when another one begins', () => {
    const picks = latest()
    const first = picks.begin()
    const second = picks.begin()
    expect(first()).toBe(false)
    expect(second()).toBe(true)
  })

  it('stops being current when invalidated', () => {
    const picks = latest()
    const only = picks.begin()
    picks.invalidate()
    expect(only()).toBe(false)
  })
})
