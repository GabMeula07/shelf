import { describe, expect, it } from 'vitest'
import { MAX_TITLE_LENGTH, normalizeTitle } from '../../src/shared/titles'

describe('normalizeTitle', () => {
  it('tira os espaços das pontas', () => {
    expect(normalizeTitle('  Aula 1  ')).toBe('Aula 1')
  })

  it('recusa título vazio ou só com espaços', () => {
    expect(normalizeTitle('')).toBeNull()
    expect(normalizeTitle('   ')).toBeNull()
  })

  it('aceita 200 caracteres e recusa 201', () => {
    expect(MAX_TITLE_LENGTH).toBe(200)
    expect(normalizeTitle('a'.repeat(200))).toBe('a'.repeat(200))
    expect(normalizeTitle('a'.repeat(201))).toBeNull()
  })
})
