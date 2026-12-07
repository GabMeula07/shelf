/** Tempo de aula como "m:ss", ou "h:mm:ss" a partir de 1 hora. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const GIB = 1024 ** 3
const MIB = 1024 ** 2

/** Tamanho em disco: "2,3 GB", "480 MB" ou "12 KB". */
export function formatBytes(bytes: number): string {
  const size = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  if (size >= GIB) return `${(size / GIB).toFixed(1).replace('.', ',')} GB`
  if (size >= MIB) return `${Math.round(size / MIB)} MB`
  return `${Math.round(size / 1024)} KB`
}

/** O que o campo "Limite (GB)" quer dizer em bytes, ou `null` se for menos de 1 GB ou não for número. */
export function limitFromGb(input: string): number | null {
  const text = input.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(text)) return null
  const gb = Number(text)
  return gb >= 1 ? Math.round(gb * GIB) : null
}

/** Quanto do módulo offline já está no disco, de 0 a 100. */
export function offlinePercent(cachedBytes: number, totalBytes: number): number {
  if (!(totalBytes > 0)) return 0
  return Math.min(100, Math.floor((cachedBytes / totalBytes) * 100))
}
