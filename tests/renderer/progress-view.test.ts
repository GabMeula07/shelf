import { describe, expect, it } from 'vitest'
import { lessonState, percentOf } from '../../src/renderer/src/progress-view'

const lesson = (positionSec: number, durationSec: number, completed = false): string =>
  lessonState({ positionSec, durationSec, completed })

describe('percentOf', () => {
  it('rounds down, so 100% means everything', () => {
    expect(percentOf(7, 22)).toBe(31)
    expect(percentOf(199, 200)).toBe(99)
    expect(percentOf(4, 4)).toBe(100)
  })

  it('is 0 without a total and never passes 100', () => {
    expect(percentOf(0, 0)).toBe(0)
    expect(percentOf(5, 0)).toBe(0)
    expect(percentOf(130, 100)).toBe(100)
  })
})

describe('lessonState', () => {
  it('is "não vista" before any position', () => {
    expect(lesson(0, 600)).toBe('não vista')
    expect(lesson(0, 0)).toBe('não vista')
  })

  it('shows the watched percentage, between 1 and 99', () => {
    expect(lesson(150, 600)).toBe('25% assistido')
    expect(lesson(1, 7200)).toBe('1% assistido')
    expect(lesson(700, 600)).toBe('99% assistido')
  })

  it('has no number when the duration is unknown', () => {
    expect(lesson(30, 0)).toBe('em andamento')
  })

  it('is "concluída ✓" whatever the position', () => {
    expect(lesson(0, 600, true)).toBe('concluída ✓')
    expect(lesson(30, 0, true)).toBe('concluída ✓')
  })
})
