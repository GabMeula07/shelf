type NumberedTitle = { number: string | null; title: string }

export function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–]+|[\s\-–]+$/g, '')
}

export function splitNumber(s: string): NumberedTitle {
  const match = s.match(/^(\d+(?:\.\d+)*)\s*[-–]?\s*(.*)$/)
  return match ? { number: match[1], title: match[2] } : { number: null, title: s }
}

// "02.01" and "2.1" are the same number
const integerParts = (n: string): string => n.split('.').map(Number).join('.')

/** "04.02" e "4.2" são o mesmo número; "4.2" e "4.20" não. */
export const sameNumber = (a: string, b: string): boolean => integerParts(a) === integerParts(b)

export function sameNode(a: NumberedTitle, b: NumberedTitle): boolean {
  const titleA = normalizeTitle(a.title)
  const titleB = normalizeTitle(b.title)
  if (a.number === null || b.number === null) return titleA === titleB
  return (
    integerParts(a.number) === integerParts(b.number) &&
    (titleA.includes(titleB) || titleB.includes(titleA))
  )
}
