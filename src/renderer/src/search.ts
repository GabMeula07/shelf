// Módulo puro: busca por nome sem diferenciar maiúsculas nem acentos.
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function filterByTitle<T extends { title: string }>(items: T[], query: string): T[] {
  const needle = fold(query.trim())
  return needle ? items.filter((item) => fold(item.title).includes(needle)) : items
}
