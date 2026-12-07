import { app } from 'electron'
import { join } from 'node:path'

// Funções, e não constantes: o caminho só é consultado no momento do uso.
export const paths = {
  userData: (): string => app.getPath('userData'),
  db: (): string => join(paths.userData(), 'library.db'),
  cacheDir: (): string => join(paths.userData(), 'cache'),
  materialsDir: (): string => join(paths.userData(), 'materials'),
  coversDir: (): string => join(paths.userData(), 'covers'),
  secrets: (): string => join(paths.userData(), 'secrets.bin')
}
