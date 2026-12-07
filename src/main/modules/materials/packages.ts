import type { CatalogMaterial } from '../catalog'

export type PackageKind = 'zip' | 'archive' | 'file'

/** Um conjunto de partes do chat que juntas formam um arquivo (ou um arquivo só). */
export type MaterialPackage = {
  /** O id da primeira parte. */
  id: string
  name: string
  kind: PackageKind
  sizeBytes: number
  parts: CatalogMaterial[]
}

const PART_SUFFIX = /\.(\d{3})$/

const kindOf = (name: string): PackageKind => {
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  if (extension === 'zip') return 'zip'
  return extension === 'rar' || extension === '7z' ? 'archive' : 'file'
}

type Part = { row: CatalogMaterial; number: number }

/** `a.zip.001`, `a.zip.002`… viram o pacote `a.zip`; o resto é um pacote de uma parte. */
export function groupPackages(rows: CatalogMaterial[]): MaterialPackage[] {
  const groups = new Map<string, { name: string; parts: Part[] }>()
  for (const row of rows) {
    const suffix = PART_SUFFIX.exec(row.fileName)
    const name = suffix ? row.fileName.slice(0, -suffix[0].length) : row.fileName
    const key = name.toLowerCase()
    const group = groups.get(key) ?? { name, parts: [] }
    group.parts.push({ row, number: suffix ? Number(suffix[1]) : 0 })
    groups.set(key, group)
  }
  return [...groups.values()]
    .map(({ name, parts }) => {
      parts.sort((a, b) => a.number - b.number || a.row.messageId - b.row.messageId)
      const sorted = parts.map((part) => part.row)
      return {
        id: sorted[0].id,
        name,
        kind: kindOf(name),
        sizeBytes: sorted.reduce((sum, part) => sum + part.sizeBytes, 0),
        parts: sorted
      }
    })
    .sort((a, b) => firstMessage(a) - firstMessage(b))
}

const firstMessage = (pkg: MaterialPackage): number =>
  Math.min(...pkg.parts.map((part) => part.messageId))
