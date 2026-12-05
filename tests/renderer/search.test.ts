import { describe, expect, it } from 'vitest'
import { filterByTitle } from '../../src/renderer/src/search'

const chats = [{ title: 'Formação Engenheiro de IA' }, { title: 'Full Cycle 4.0' }]
const titles = (query: string): string[] => filterByTitle(chats, query).map((c) => c.title)

describe('filterByTitle', () => {
  it('ignores case and accents on both sides', () => {
    expect(titles('FORMACAO')).toEqual(['Formação Engenheiro de IA'])
    expect(titles('fúll')).toEqual(['Full Cycle 4.0'])
    // acento decomposto (NFD) digitado ou vindo do Telegram
    expect(titles('formação')).toEqual(['Formação Engenheiro de IA'])
  })

  it('keeps everything for a blank query and nothing without a match', () => {
    expect(titles('  ')).toHaveLength(2)
    expect(titles('python')).toEqual([])
  })

  it('treats the query as plain text', () => {
    expect(titles('4.0')).toEqual(['Full Cycle 4.0'])
    expect(titles('.*')).toEqual([])
  })
})
