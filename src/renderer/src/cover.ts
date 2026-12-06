const GRADIENTS = [
  'linear-gradient(135deg, #1f6f5a, #2b4a9a)',
  'linear-gradient(135deg, #7a3fa0, #d0576b)',
  'linear-gradient(135deg, #2b4a9a, #6db7f2)'
]

/** Capa gerada de um curso: iniciais do título e um gradiente estável pelo id. */
export function courseCover(id: string, title: string): { initials: string; gradient: string } {
  const words = title.match(/[\p{L}\p{N}]+/gu) ?? []
  const initials =
    words
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join('') || '?'
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return { initials, gradient: GRADIENTS[hash % GRADIENTS.length] }
}
