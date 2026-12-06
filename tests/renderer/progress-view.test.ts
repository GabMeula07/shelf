import { describe, expect, it } from 'vitest'
import { lessonLabel } from '../../src/renderer/src/progress-view'

describe('lessonLabel', () => {
  it('is "não vista" before any position', () => {
    expect(lessonLabel({ status: 'not-started', watchedPercent: null })).toBe('não vista')
  })

  it('shows the watched percentage the main computed', () => {
    expect(lessonLabel({ status: 'in-progress', watchedPercent: 25 })).toBe('25% assistido')
  })

  it('has no number when the duration is unknown', () => {
    expect(lessonLabel({ status: 'in-progress', watchedPercent: null })).toBe('em andamento')
  })

  it('is "concluída ✓" for a completed lesson', () => {
    expect(lessonLabel({ status: 'completed', watchedPercent: null })).toBe('concluída ✓')
  })
})
