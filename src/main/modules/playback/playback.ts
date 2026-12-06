import type { Db } from '../../platform/db/database'
import type { Settings } from '../../platform/settings'
import type { CatalogRepository } from '../catalog'
import type { MediaHandle, TelegramGateway } from '../telegram'
import { BlockCache } from './block-cache'
import { CacheIndex } from './cache-index'
import { CACHE_LIMIT_DEFAULT_BYTES, CACHE_LIMIT_SETTING } from './cache-limit'
import { LessonExports } from './lesson-exports'
import { lessonResolver } from './lesson-resolver'
import { MediaServer } from './media-server'

export type PlaybackDeps = {
  db: Db
  settings: Pick<Settings, 'get' | 'set'>
  catalog: Pick<CatalogRepository, 'getLesson'>
  gateway: Pick<TelegramGateway, 'openMedia'>
  cacheDir: string
  tmpRoot: string
}

/** Porta do módulo: tocar uma aula pelo servidor local e exportá-la para outro player. */
export class Playback {
  private constructor(
    private readonly catalog: Pick<CatalogRepository, 'getLesson'>,
    private readonly cache: BlockCache,
    private readonly server: MediaServer,
    private readonly exports: LessonExports,
    private readonly resolve: (lessonId: string) => Promise<MediaHandle>
  ) {}

  static async start(deps: PlaybackDeps): Promise<Playback> {
    const { db, settings, catalog, gateway, cacheDir, tmpRoot } = deps
    if (settings.get(CACHE_LIMIT_SETTING) === null) {
      settings.set(CACHE_LIMIT_SETTING, String(CACHE_LIMIT_DEFAULT_BYTES))
    }
    LessonExports.removeLeftovers(tmpRoot)
    // um só resolver: o servidor e as exportações leem a aula do mesmo jeito
    const resolve = lessonResolver(catalog, gateway)
    const cache = new BlockCache(cacheDir, new CacheIndex(db), settings)
    const server = new MediaServer(cache, resolve)
    await server.start()
    return new Playback(catalog, cache, server, new LessonExports(tmpRoot), resolve)
  }

  /** URL local da aula. Um id desconhecido lança antes de mexer no cache. */
  open(lessonId: string): string {
    this.catalog.getLesson(lessonId)
    this.cache.setActive(lessonId)
    this.cache.enforceLimit()
    return this.server.urlFor(lessonId)
  }

  /** Caminho de uma cópia completa da aula, baixada pelo cache. */
  async exportLesson(lessonId: string): Promise<string> {
    const { title } = this.catalog.getLesson(lessonId)
    return this.exports.export(this.cache, lessonId, await this.resolve(lessonId), title)
  }

  /** A pasta de exportação some na hora; a promessa resolve quando o servidor fecha. */
  stop(): Promise<void> {
    // primeiro: downloads e exportações que terminarem depois não tocam o banco
    this.cache.close()
    const stopped = this.server.stop()
    this.exports.dispose()
    return stopped
  }
}
