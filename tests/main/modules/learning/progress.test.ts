import { describe, expect, it } from 'vitest'
import { applyProgress, resumeAt } from '../../../../src/main/modules/learning'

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
