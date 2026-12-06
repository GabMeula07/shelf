import type { CatalogRepository } from '../catalog'
import type { MediaHandle, TelegramGateway } from '../telegram'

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
