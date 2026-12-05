import type { ParsedCaption, PathSegment } from '../../shared/types'
import { splitNumber } from './normalize'

type Heading = Omit<ParsedCaption, 'path'>

function parseHeading(line: string): Heading {
  const codeMatch = line.match(/^#F(\d+)\s+/)
  if (!codeMatch) return { code: null, number: null, title: line }

  const rest = line.slice(codeMatch[0].length)
  const numbered = rest.match(/^(\d+(?:\.\d+)*)\s*-\s*(.*)$/)
  const title = (numbered ? numbered[2] : rest).replace(/\s*-\s*By\s+@\S+.*$/i, '').trim()
  return { code: `F${codeMatch[1]}`, number: numbered ? numbered[1] : null, title }
}

function parseSegment(line: string): PathSegment {
  const nested = line.match(/^(=+)\s*(.*)$/)
  const level = nested ? nested[1].length + 1 : 1
  return { level, ...splitNumber(nested ? nested[2] : line) }
}

export function parseCaption(text: string): ParsedCaption {
  const [first = '', ...rest] = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const path = rest.filter((line) => !line.startsWith('#')).map(parseSegment)
  return { ...parseHeading(first), path }
}
