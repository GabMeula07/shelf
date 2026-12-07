import {
  closeSync,
  createReadStream,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  writeSync
} from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { Unzip, UnzipInflate } from 'fflate'

export type ExtractLimits = { maxEntries: number; maxBytes: number }

export const DEFAULT_LIMITS: ExtractLimits = { maxEntries: 50_000, maxBytes: 20 * 1024 ** 3 }

const JUNK_NAMES = new Set(['.ds_store', 'thumbs.db'])
const JUNK_FOLDERS = new Set(['__pycache__', '__macosx'])

/**
 * O caminho relativo (com `/`) em que a entrada será gravada; `null` para pasta e lixo.
 * Lança `UNSAFE_ENTRY` para o que sairia da pasta de destino.
 */
function safeRelPath(entryName: string): string | null {
  const name = entryName.replace(/\\/g, '/')
  const segments = name.split('/')
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name) || segments.includes('..')) {
    throw new Error('UNSAFE_ENTRY')
  }
  if (name.endsWith('/')) return null
  const parts = segments.filter((part) => part !== '' && part !== '.')
  const file = parts[parts.length - 1]?.toLowerCase()
  if (!file) return null
  if (JUNK_NAMES.has(file) || file.endsWith('.pyc')) return null
  if (parts.slice(0, -1).some((folder) => JUNK_FOLDERS.has(folder.toLowerCase()))) return null
  return parts.join('/')
}

function assertLooksLikeZip(zipPath: string): void {
  const header = Buffer.alloc(4)
  const fd = openSync(zipPath, 'r')
  try {
    readSync(fd, header, 0, 4, 0)
  } finally {
    closeSync(fd)
  }
  // local file header ou o fim de um zip vazio
  if (header[0] !== 0x50 || header[1] !== 0x4b || ![3, 5].includes(header[2])) {
    throw new Error('BAD_ARCHIVE')
  }
}

const published = new Set(['UNSAFE_ENTRY', 'ARCHIVE_TOO_LARGE'])

/**
 * Extrai o zip em fluxo para `destDir` e devolve os arquivos gravados, em ordem alfabética.
 * Qualquer falha apaga `destDir` e rejeita com `UNSAFE_ENTRY`, `ARCHIVE_TOO_LARGE` ou
 * `BAD_ARCHIVE`.
 */
export async function extractZip(
  zipPath: string,
  destDir: string,
  limits: ExtractLimits = DEFAULT_LIMITS
): Promise<string[]> {
  assertLooksLikeZip(zipPath)
  const root = resolve(destDir)
  mkdirSync(root, { recursive: true })

  const written = new Set<string>()
  const open = new Set<number>()
  let failure: Error | null = null
  let entries = 0
  let bytes = 0

  const unzip = new Unzip((file) => {
    if (failure) return
    try {
      const rel = safeRelPath(file.name)
      if (rel === null) return
      if (++entries > limits.maxEntries) throw new Error('ARCHIVE_TOO_LARGE')
      const target = join(root, ...rel.split('/'))
      if (!resolve(target).startsWith(root + sep)) throw new Error('UNSAFE_ENTRY')
      mkdirSync(dirname(target), { recursive: true })
      const fd = openSync(target, 'w')
      open.add(fd)
      file.ondata = (error, chunk, final) => {
        if (failure) return
        try {
          if (error) throw error
          bytes += chunk.length
          if (bytes > limits.maxBytes) throw new Error('ARCHIVE_TOO_LARGE')
          writeSync(fd, chunk)
          if (final) {
            closeSync(fd)
            open.delete(fd)
            written.add(rel)
          }
        } catch (thrown) {
          failure ??= thrown as Error
        }
      }
      file.start()
    } catch (thrown) {
      failure ??= thrown as Error
    }
  })
  unzip.register(UnzipInflate)

  try {
    for await (const chunk of createReadStream(zipPath)) {
      unzip.push(chunk as Uint8Array)
      if (failure) break
    }
    if (!failure) unzip.push(new Uint8Array(), true)
  } catch (thrown) {
    failure ??= thrown as Error
  }

  // uma entrada que começou e não terminou: o zip foi cortado
  if (!failure && open.size > 0) failure = new Error('BAD_ARCHIVE')
  for (const fd of open) closeSync(fd)
  if (failure) {
    rmSync(root, { recursive: true, force: true })
    throw new Error(published.has(failure.message) ? failure.message : 'BAD_ARCHIVE')
  }
  return [...written].sort()
}
