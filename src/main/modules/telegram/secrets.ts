import { safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { paths } from '../../platform/paths'
import { hasSecureStorage } from './secure-storage'

export { hasSecureStorage }

type Secrets = { apiId: number; apiHash: string; session: string }

// Só usar depois de `app.whenReady()`: antes disso o backend do Linux é "unknown".
export const secrets = {
  load(): Secrets | null {
    if (!existsSync(paths.secrets())) return null
    try {
      return JSON.parse(safeStorage.decryptString(readFileSync(paths.secrets()))) as Secrets
    } catch {
      // Arquivo corrompido ou chave do cofre trocada: é preciso entrar de novo.
      return null
    }
  },

  save(value: Secrets): void {
    // getSelectedStorageBackend() só existe no Linux.
    const backend = process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : ''
    if (!hasSecureStorage(process.platform, safeStorage.isEncryptionAvailable(), backend)) {
      throw new Error('NO_SECRET_STORE')
    }
    mkdirSync(dirname(paths.secrets()), { recursive: true })
    // Escrita atômica: uma queda no meio não deixa o arquivo pela metade.
    const temp = `${paths.secrets()}.tmp`
    // `mode` só vale na criação, então uma sobra anterior é removida antes.
    rmSync(temp, { force: true })
    writeFileSync(temp, safeStorage.encryptString(JSON.stringify(value)), {
      mode: 0o600,
      flag: 'wx'
    })
    renameSync(temp, paths.secrets())
  },

  clear(): void {
    rmSync(paths.secrets(), { force: true })
  }
}
