import type { CatalogRepository, CoverStore } from '../catalog'
import type { TelegramGateway } from '../telegram'

/** Busca, uma vez, a foto dos cursos importados antes de a capa existir. */
export class CoverBackfill {
  private running: Promise<number> | null = null

  constructor(
    private readonly gw: Pick<TelegramGateway, 'chatPhoto'>,
    private readonly catalog: CatalogRepository,
    private readonly covers: CoverStore,
    private readonly now: () => number = () => Date.now()
  ) {}

  /** Devolve quantas fotos baixou. Chamadas simultâneas dividem a mesma execução. */
  run(): Promise<number> {
    this.running ??= this.work().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async work(): Promise<number> {
    let stored = 0
    // um curso por vez: o Telegram limita o ritmo das buscas
    for (const { id, peer } of this.catalog.coursesWithoutCover()) {
      let photo: Buffer | null
      try {
        photo = await this.gw.chatPhoto(peer)
      } catch {
        // could not ask (offline, session): leave it pending for the next time
        continue
      }
      this.catalog.setCover(id, photo ? this.covers.save(id, photo) : null, this.now())
      if (photo) stored += 1
    }
    return stored
  }
}
