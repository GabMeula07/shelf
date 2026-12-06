import { describe, expect, it } from 'vitest'
import { formatClock } from '../../src/renderer/src/format'

describe('formatClock', () => {
  it('formata zero', () => expect(formatClock(0)).toBe('0:00'))
  it('formata minutos e segundos', () => {
    expect(formatClock(754)).toBe('12:34')
    expect(formatClock(1210)).toBe('20:10')
  })
  it('inclui horas a partir de 1 hora', () => expect(formatClock(3723)).toBe('1:02:03'))
  it('trunca fração em vez de arredondar', () => expect(formatClock(59.9)).toBe('0:59'))
  it('trata valores inválidos como zero', () => {
    expect(formatClock(-5)).toBe('0:00')
    expect(formatClock(NaN)).toBe('0:00')
    expect(formatClock(Infinity)).toBe('0:00')
  })
})
