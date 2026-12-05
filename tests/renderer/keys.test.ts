import { describe, expect, it } from 'vitest'
import { keyToAction } from '../../src/renderer/src/lib/keys'

describe('keyToAction', () => {
  it.each([
    [' ', 'toggle'],
    ['ArrowLeft', 'back10'],
    ['ArrowRight', 'fwd10'],
    ['n', 'next'],
    ['N', 'next'],
    ['f', 'fullscreen'],
    ['F', 'fullscreen']
  ])('maps %j to %s', (key, action) => {
    expect(keyToAction(key)).toBe(action)
  })

  it('ignores other keys', () => {
    expect(keyToAction('x')).toBeNull()
    expect(keyToAction('toString')).toBeNull()
  })
})
