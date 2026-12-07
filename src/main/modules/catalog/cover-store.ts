import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Fotos de chat guardadas em disco, uma por curso. */
export class CoverStore {
  constructor(private readonly dir: string) {}

  save(courseId: string, image: Buffer): string {
    mkdirSync(this.dir, { recursive: true })
    const path = join(this.dir, `${courseId}.jpg`)
    writeFileSync(path, image)
    return path
  }

  dataUrl(path: string | null): string | null {
    if (!path) return null
    try {
      return `data:image/jpeg;base64,${readFileSync(path).toString('base64')}`
    } catch {
      return null
    }
  }
}
