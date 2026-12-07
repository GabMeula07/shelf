export const MAX_TITLE_LENGTH = 200

/** O título sem os espaços das pontas, ou `null` se ficou vazio ou passa do limite. */
export function normalizeTitle(raw: string): string | null {
  const title = raw.trim()
  return title.length > 0 && title.length <= MAX_TITLE_LENGTH ? title : null
}
