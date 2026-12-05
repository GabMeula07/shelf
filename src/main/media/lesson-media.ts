import { mkdtemp, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { LibraryStore } from '../db/library-store'
import type { MediaHandle, TelegramGateway } from '../telegram/gateway'
import { BLOCK, type BlockCache } from './block-cache'

const MAX_NAME_BYTES = 200

// A extensão decide qual programa abre o arquivo: nunca vem do título.
const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpg'
}

export function lessonFileName(title: string, mimeType: string): string {
  let name = title
    // separadores, caracteres proibidos no Windows e controles
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, '_')
    .trim()
    .replace(/^\.+/, '')
  while (Buffer.byteLength(name) > MAX_NAME_BYTES) name = [...name].slice(0, -1).join('')
  return `${name || 'aula'}.${EXTENSIONS[mimeType] ?? 'mp4'}`
}

/**
 * Tamanho e tipo vêm do banco; o Telegram só é consultado quando falta um bloco no cache,
 * por isso trechos já baixados tocam sem internet. Ids que o banco não conhece são recusados.
 */
export function lessonResolver(
  store: LibraryStore,
  gw: Pick<TelegramGateway, 'openMedia'>
): (lessonId: string) => Promise<MediaHandle> {
  return async (lessonId) => {
    const { peer, messageId, sizeBytes, mimeType } = store.getLessonPlayback(lessonId)
    let remote: Promise<MediaHandle> | null = null
    return {
      sizeBytes,
      mimeType,
      async fetchBlock(index) {
        remote ??= gw.openMedia(peer, messageId)
        try {
          return await (await remote).fetchBlock(index)
        } catch (error) {
          // a próxima tentativa reabre: a conexão pode ter sido trocada
          remote = null
          throw error
        }
      }
    }
  }
}

/** Baixa a aula inteira (pelo cache) para uma pasta nova e privada dentro de `tmpRoot`. */
export async function exportLesson(
  cache: BlockCache,
  lessonId: string,
  src: MediaHandle,
  title: string,
  tmpRoot: string
): Promise<string> {
  // pasta imprevisível: no Linux o /tmp é compartilhado entre usuários
  const dir = await mkdtemp(join(tmpRoot, 'curso-'))
  const path = join(dir, lessonFileName(title, src.mimeType))
  try {
    const file = await open(path, 'wx', 0o600)
    try {
      for (let index = 0; index * BLOCK < src.sizeBytes; index++) {
        await file.writeFile(await cache.getBlock(lessonId, src, index))
      }
    } finally {
      await file.close()
    }
  } catch (error) {
    await rm(dir, { recursive: true, force: true })
    throw error
  } finally {
    cache.enforceLimit()
  }
  return path
}
