import { describe, expect, it } from 'vitest'
import {
  applyProgress,
  lessonStatus,
  percentOf,
  resumeAt,
  watchedPercent
} from '../../../../src/main/modules/learning/progress'

describe('applyProgress', () => {
  it('completes at 90% of the duration', () => {
    expect(applyProgress(false, 89, 100).completed).toBe(false)
    expect(applyProgress(false, 90, 100)).toEqual({ positionSec: 90, completed: true })
  })

  it('never uncompletes', () => {
    expect(applyProgress(true, 10, 100).completed).toBe(true)
  })

  it('does not complete a lesson of unknown duration', () => {
    expect(applyProgress(false, 10, 0).completed).toBe(false)
  })
})

describe('resumeAt', () => {
  it('restarts a completed lesson watched to the end', () => {
    expect(resumeAt(99, 100, true)).toBe(0)
  })

  it('keeps the position otherwise', () => {
    expect(resumeAt(42, 100, true)).toBe(42)
    expect(resumeAt(99, 100, false)).toBe(99)
    expect(resumeAt(42, 0, true)).toBe(42)
  })
})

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

describe('lesson status and watched percentage', () => {
  const view = (positionSec: number, durationSec: number, completed = false): unknown => {
    const status = lessonStatus(positionSec, completed)
    return [status, watchedPercent(positionSec, durationSec, status)]
  }

  it('is not started before any position', () => {
    expect(view(0, 600)).toEqual(['not-started', null])
    expect(view(0, 0)).toEqual(['not-started', null])
  })

  it('shows the watched percentage, between 1 and 99', () => {
    expect(view(150, 600)).toEqual(['in-progress', 25])
    expect(view(1, 7200)).toEqual(['in-progress', 1])
    expect(view(700, 600)).toEqual(['in-progress', 99])
  })

  it('has no number when the duration is unknown', () => {
    expect(view(30, 0)).toEqual(['in-progress', null])
  })

  it('is completed whatever the position', () => {
    expect(view(0, 600, true)).toEqual(['completed', null])
    expect(view(30, 0, true)).toEqual(['completed', null])
  })
})
