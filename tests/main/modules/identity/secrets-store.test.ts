import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ dir: '', available: true, calls: 0 }))

// safeStorage falso: "cifra" invertendo os bytes, o bastante para ver o que vai ao disco.
vi.mock('electron', () => ({
  app: { getPath: () => state.dir },
  safeStorage: {
    isEncryptionAvailable: () => {
      state.calls++
      return state.available
    },
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (s: string) => Buffer.from(s).reverse(),
    decryptString: (b: Buffer) => Buffer.from(b).reverse().toString()
  }
}))

const value = { apiId: 1, apiHash: 'fake-hash', session: 'fake-session' }
const file = (): string => join(state.dir, 'secrets.bin')

describe('secrets', () => {
  beforeEach(() => {
    state.dir = mkdtempSync(join(tmpdir(), 'secrets-'))
    state.available = true
  })
  afterEach(() => rmSync(state.dir, { recursive: true, force: true }))

  it('does not touch safeStorage on import', async () => {
    await import('../../../../src/main/modules/identity/secrets')
    expect(state.calls).toBe(0)
  })

  it('saves encrypted, loads back and clears', async () => {
    const { secrets } = await import('../../../../src/main/modules/identity/secrets')
    expect(secrets.load()).toBeNull()
    secrets.save(value)
    expect(readFileSync(file()).toString()).not.toContain('fake-session')
    expect(secrets.load()).toEqual(value)
    secrets.clear()
    expect(secrets.load()).toBeNull()
  })

  it('writes nothing without a secure store', async () => {
    const { secrets } = await import('../../../../src/main/modules/identity/secrets')
    state.available = false
    expect(() => secrets.save(value)).toThrow('NO_SECRET_STORE')
    expect(existsSync(file())).toBe(false)
  })

  it('replaces the file through a private temp file', async () => {
    const { secrets } = await import('../../../../src/main/modules/identity/secrets')
    writeFileSync(`${file()}.tmp`, 'leftover')
    chmodSync(`${file()}.tmp`, 0o644)
    writeFileSync(file(), 'old')
    chmodSync(file(), 0o644)
    const inode = statSync(file()).ino
    secrets.save(value)
    expect(statSync(file()).ino).not.toBe(inode)
    expect(statSync(file()).mode & 0o777).toBe(0o600)
    expect(readdirSync(state.dir)).toEqual(['secrets.bin'])
    expect(secrets.load()).toEqual(value)
  })
})
