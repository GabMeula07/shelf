import { describe, expect, it } from 'vitest'
import { filterByTitle } from '../../src/renderer/src/search'

const chats = [{ title: 'Formação Analista de Dados' }, { title: 'Fullstack 4.0' }]
const titles = (query: string): string[] => filterByTitle(chats, query).map((c) => c.title)

describe('filterByTitle', () => {
  it('ignores case and accents on both sides', () => {
    expect(titles('FORMACAO')).toEqual(['Formação Analista de Dados'])
    expect(titles('fúll')).toEqual(['Fullstack 4.0'])
    // acento decomposto (NFD) digitado ou vindo do Telegram
    expect(titles('formação')).toEqual(['Formação Analista de Dados'])
  })

  it('keeps everything for a blank query and nothing without a match', () => {
    expect(titles('  ')).toHaveLength(2)
    expect(titles('python')).toEqual([])
  })

  it('treats the query as plain text', () => {
    expect(titles('4.0')).toEqual(['Fullstack 4.0'])
    expect(titles('.*')).toEqual([])
  })
})
