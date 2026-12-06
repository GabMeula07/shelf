import { describe, expect, it } from 'vitest'
import { courseCover } from '../../src/renderer/src/cover'

describe('courseCover', () => {
  it('usa as iniciais das duas primeiras palavras, em maiúsculas', () => {
    expect(courseCover('c1', 'full cycle 4.0 juniors').initials).toBe('FC')
  })
  it('aceita título de uma palavra, vazio ou só com símbolos', () => {
    expect(courseCover('c1', 'Agno').initials).toBe('A')
    expect(courseCover('c1', '').initials).toBe('?')
    expect(courseCover('c1', '[Terceiro curso]').initials).toBe('TC')
  })
  it('é estável para o mesmo id e devolve um gradiente conhecido', () => {
    const a = courseCover('abc', 'X')
    expect(courseCover('abc', 'Y').gradient).toBe(a.gradient)
    expect(a.gradient).toMatch(/^linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/)
  })
})
