import type { Db } from '../../platform/db/database'
import type { Settings } from '../../platform/settings'
import type { CacheUsage, OfflineModule } from '../../../shared/types'
import type { CatalogRepository } from '../catalog'
import type { MediaHandle, TelegramGateway } from '../telegram'
import { BLOCK, BlockCache } from './block-cache'
import { CacheIndex } from './cache-index'
import {
  CACHE_LIMIT_DEFAULT_BYTES,
  CACHE_LIMIT_MIN_BYTES,
  CACHE_LIMIT_SETTING
} from './cache-limit'
import { LessonExports } from './lesson-exports'
import { lessonResolver } from './lesson-resolver'
import { MediaServer } from './media-server'
import { OfflineIndex } from './offline-index'

type PlaybackCatalog = Pick<CatalogRepository, 'getLesson' | 'getNode'>

export type PlaybackDeps = {
  db: Db
  settings: Pick<Settings, 'get' | 'set'>
  catalog: PlaybackCatalog
  gateway: Pick<TelegramGateway, 'openMedia'>
  cacheDir: string
  tmpRoot: string
}

/** Porta do módulo: tocar uma aula pelo servidor local e exportá-la para outro player. */
export class Playback {
  // Um download por vez, na ordem em que foram pedidos.
  private queue: Promise<void> = Promise.resolve()
  private readonly queued = new Set<string>()

  private constructor(
    private readonly catalog: PlaybackCatalog,
    private readonly cache: BlockCache,
    private readonly offline: OfflineIndex,
    private readonly settings: Pick<Settings, 'set'>,
    private readonly index: CacheIndex,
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
    const offline = new OfflineIndex(db)
    const index = new CacheIndex(db)
    const cache = new BlockCache(cacheDir, index, settings, () => offline.pinned())
    const server = new MediaServer(cache, resolve)
    await server.start()
    return new Playback(
      catalog,
      cache,
      offline,
      settings,
      index,
      server,
      new LessonExports(tmpRoot),
      resolve
    )
  }

  /** O que conta no limite e o limite. Aulas de módulos offline não entram na soma. */
  cacheUsage(): CacheUsage {
    return { usedBytes: this.cache.usedBytes(), limitBytes: this.cache.limitBytes() }
  }

  /** Menos de 1 GB lança `INVALID_CACHE_LIMIT` e o limite anterior continua. */
  setCacheLimit(bytes: number): void {
    if (!Number.isFinite(bytes) || bytes < CACHE_LIMIT_MIN_BYTES) {
      throw new Error('INVALID_CACHE_LIMIT')
    }
    this.settings.set(CACHE_LIMIT_SETTING, String(Math.round(bytes)))
    this.cache.enforceLimit()
  }

  /** Fixa as aulas do módulo e começa a baixá-las em segundo plano. Repetir retoma. */
  makeOffline(nodeId: string): void {
    const node = this.catalog.getNode(nodeId)
    this.offline.add(nodeId, node.lessonIds)
    this.enqueue(nodeId)
  }

  /** Para o download e apaga do disco as aulas que só este módulo fixava. */
  releaseOffline(nodeId: string): void {
    for (const lessonId of this.offline.remove(nodeId)) this.cache.remove(lessonId)
  }

  listOffline(): OfflineModule[] {
    const modules: OfflineModule[] = []
    for (const nodeId of this.offline.nodes()) {
      let node
      try {
        node = this.catalog.getNode(nodeId)
      } catch {
        // o módulo foi apagado em Organizar curso: o que baixou volta a ser cache comum
        this.offline.remove(nodeId)
        continue
      }
      const lessonIds = this.offline.lessonsOf(nodeId)
      let cachedBytes = 0
      let totalBytes = 0
      for (const lessonId of lessonIds) {
        try {
          totalBytes += this.catalog.getLesson(lessonId).sizeBytes
        } catch {
          continue
        }
        cachedBytes += this.index.get(lessonId)?.bytesCached ?? 0
      }
      const done = totalBytes > 0 && cachedBytes >= totalBytes
      modules.push({
        nodeId,
        courseId: node.courseId,
        courseTitle: node.courseTitle,
        title: node.title,
        number: node.number,
        lessonCount: lessonIds.length,
        cachedBytes,
        totalBytes,
        state: done ? 'done' : this.queued.has(nodeId) ? 'downloading' : 'paused'
      })
    }
    return modules
  }

  private enqueue(nodeId: string): void {
    if (this.queued.has(nodeId)) return
    this.queued.add(nodeId)
    this.queue = this.queue
      .then(() => this.download(nodeId))
      // sem rede ou sem o Telegram: o módulo fica parado e "Continuar" tenta de novo
      .catch(() => {})
      .finally(() => this.queued.delete(nodeId))
  }

  private async download(nodeId: string): Promise<void> {
    for (const lessonId of this.offline.lessonsOf(nodeId)) {
      const media = await this.resolve(lessonId)
      const blocks = Math.ceil(media.sizeBytes / BLOCK)
      for (let index = 0; index < blocks; index++) {
        // solto no meio do download: para sem baixar mais nada
        if (!this.offline.has(nodeId)) return
        await this.cache.getBlock(lessonId, media, index)
      }
    }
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
