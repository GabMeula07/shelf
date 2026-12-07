import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatClock,
  limitFromGb,
  offlinePercent
} from '../../src/renderer/src/format'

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

describe('formatBytes', () => {
  it('uses GB with a comma, then MB, then KB', () => {
    expect(formatBytes(2.34 * 1024 ** 3)).toBe('2,3 GB')
    expect(formatBytes(480 * 1024 ** 2)).toBe('480 MB')
    expect(formatBytes(12 * 1024)).toBe('12 KB')
  })

  it('treats nonsense as zero', () => {
    expect(formatBytes(-5)).toBe('0 KB')
    expect(formatBytes(NaN)).toBe('0 KB')
  })
})

describe('limitFromGb', () => {
  it('turns whole and decimal GB into bytes', () => {
    expect(limitFromGb('5')).toBe(5 * 1024 ** 3)
    expect(limitFromGb(' 1,5 ')).toBe(1.5 * 1024 ** 3)
  })

  it.each(['', '0', '0.9', '-2', 'abc', '1e3', '2 GB'])('refuses %j', (input) => {
    expect(limitFromGb(input)).toBeNull()
  })
})

describe('offlinePercent', () => {
  it('rounds down and stays within 0 and 100', () => {
    expect(offlinePercent(1, 3)).toBe(33)
    expect(offlinePercent(5, 3)).toBe(100)
    expect(offlinePercent(0, 0)).toBe(0)
  })
})
