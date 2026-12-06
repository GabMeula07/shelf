import { existsSync, lstatSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { CatalogRepository } from '../modules/catalog'
import type { MediaHandle, TelegramGateway } from '../modules/telegram'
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
  catalog: Pick<CatalogRepository, 'getLesson'>,
  gw: Pick<TelegramGateway, 'openMedia'>
): (lessonId: string) => Promise<MediaHandle> {
  return async (lessonId) => {
    const { peer, messageId, sizeBytes, mimeType } = catalog.getLesson(lessonId)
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

// Específico o bastante para a limpeza não atingir pastas de outros programas.
const EXPORT_PREFIX = 'cursos-telegram-export-'
// o mkdtemp acrescenta exatamente seis letras ou dígitos
const EXPORT_DIR = new RegExp(`^${EXPORT_PREFIX}[A-Za-z0-9]{6}$`)

function removeDir(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true })
  } catch {
    // limpeza é melhor esforço: a próxima abertura do app tenta de novo
  }
}

/** Cópias inteiras para o player externo: uma pasta privada por execução do app. */
export class LessonExports {
  private dir: string | null = null
  private readonly pending = new Map<string, Promise<string>>()

  constructor(private readonly tmpRoot: string) {}

  /** Apaga as pastas que execuções anteriores não conseguiram remover. */
  static removeLeftovers(tmpRoot: string, uid = process.getuid?.()): void {
    let names: string[]
    try {
      names = readdirSync(tmpRoot)
    } catch {
      return
    }
    for (const name of names.filter((entry) => EXPORT_DIR.test(entry))) {
      const path = join(tmpRoot, name)
      // lstat: um link simbólico com esse nome não é seguido nem apagado
      const info = lstatSync(path, { throwIfNoEntry: false })
      // sem getuid (Windows) a pasta temporária já é de um só usuário
      if (info?.isDirectory() && (uid === undefined || info.uid === uid)) removeDir(path)
    }
  }

  /** Devolve o caminho da cópia completa, baixando (pelo cache) só se ela não existir. */
  export(cache: BlockCache, lessonId: string, src: MediaHandle, title: string): Promise<string> {
    let request = this.pending.get(lessonId)
    if (!request) {
      request = this.copy(cache, lessonId, src, title).finally(() => this.pending.delete(lessonId))
      this.pending.set(lessonId, request)
    }
    return request
  }

  dispose(): void {
    if (this.dir) removeDir(this.dir)
    this.dir = null
  }

  private async copy(
    cache: BlockCache,
    lessonId: string,
    src: MediaHandle,
    title: string
  ): Promise<string> {
    // pasta imprevisível: no Linux o /tmp é compartilhado entre usuários
    if (!this.dir || !existsSync(this.dir)) {
      this.dir = mkdtempSync(join(this.tmpRoot, EXPORT_PREFIX))
    }
    const dir = join(this.dir, lessonId)
    const path = join(dir, lessonFileName(title, src.mimeType))
    if (statSync(path, { throwIfNoEntry: false })?.size === src.sizeBytes) return path

    const partial = `${path}.part`
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const file = await open(partial, 'w', 0o600)
      try {
        for (let index = 0; index * BLOCK < src.sizeBytes; index++) {
          await file.writeFile(await cache.getBlock(lessonId, src, index))
        }
      } finally {
        await file.close()
      }
      // só um arquivo completo ganha o nome final
      await rename(partial, path)
    } catch (error) {
      await rm(partial, { force: true })
      throw error
    } finally {
      cache.enforceLimit()
    }
    return path
  }
}
