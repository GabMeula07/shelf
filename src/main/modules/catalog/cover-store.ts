import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** `data:` URL de uma imagem JPEG. */
export const toDataUrl = (image: Buffer): string =>
  `data:image/jpeg;base64,${image.toString('base64')}`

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
      return toDataUrl(readFileSync(path))
    } catch {
      return null
    }
  }
}
