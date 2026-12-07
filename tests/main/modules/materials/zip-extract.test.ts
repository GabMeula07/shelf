import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { extractZip } from '../../../../src/main/modules/materials/zip-extract'

const text = (s: string): Uint8Array => new TextEncoder().encode(s)

let root: string
let dest: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'zip-extract-'))
  dest = join(root, 'out', 'pacote')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function zipOf(files: Record<string, Uint8Array>): string {
  const path = join(root, 'in.zip')
  writeFileSync(path, zipSync(files))
  return path
}

describe('extractZip', () => {
  it('extracts files with their folders and lists them sorted', async () => {
    const zip = zipOf({ 'a/b.txt': text('bê'), 'c.pdf': text('pdf') })
    expect(await extractZip(zip, dest)).toEqual(['a/b.txt', 'c.pdf'])
    expect(readFileSync(join(dest, 'a', 'b.txt'), 'utf8')).toBe('bê')
    expect(readFileSync(join(dest, 'c.pdf'), 'utf8')).toBe('pdf')
  })

  it('extracts empty files', async () => {
    expect(await extractZip(zipOf({ 'vazio.txt': new Uint8Array() }), dest)).toEqual(['vazio.txt'])
    expect(existsSync(join(dest, 'vazio.txt'))).toBe(true)
  })

  it.each(['../fora.txt', '/abs.txt', 'C:/x.txt', 'a/../../x.txt', '..\\x.txt', '\\raiz.txt'])(
    'refuses the unsafe entry %s and leaves nothing on disk',
    async (name) => {
      const zip = zipOf({ 'ok.txt': text('ok'), [name]: text('x') })
      await expect(extractZip(zip, dest)).rejects.toThrow('UNSAFE_ENTRY')
      expect(existsSync(dest)).toBe(false)
      expect(existsSync(join(root, 'fora.txt'))).toBe(false)
      expect(existsSync(join(root, 'out', 'x.txt'))).toBe(false)
    }
  )

  it('replaces characters the file system reads specially, so a name cannot become a stream or a drive', async () => {
    const zip = zipOf({ 'Aula 1: Intro.pdf': text('a'), 'pasta/arq:fluxo.txt': text('b') })
    expect(await extractZip(zip, dest)).toEqual(['Aula 1_ Intro.pdf', 'pasta/arq_fluxo.txt'])
    expect(existsSync(join(dest, 'Aula 1_ Intro.pdf'))).toBe(true)
  })

  it('skips junk files', async () => {
    const zip = zipOf({
      'bom.txt': text('1'),
      '__pycache__/m.cpython.pyc': text('2'),
      'pkg/mod.pyc': text('3'),
      '.DS_Store': text('4'),
      'sub/Thumbs.db': text('5'),
      '__MACOSX/._bom.txt': text('6')
    })
    expect(await extractZip(zip, dest)).toEqual(['bom.txt'])
    expect(existsSync(join(dest, '__MACOSX'))).toBe(false)
  })

  it('keeps a zip inside the zip as a plain file', async () => {
    const inner = zipSync({ 'x.txt': text('x') })
    const zip = zipOf({ 'extra.zip': inner })
    expect(await extractZip(zip, dest)).toEqual(['extra.zip'])
    expect(readFileSync(join(dest, 'extra.zip')).length).toBe(inner.length)
  })

  it('refuses too many entries and removes the folder', async () => {
    const zip = zipOf({ '1': text('1'), '2': text('2'), '3': text('3') })
    await expect(extractZip(zip, dest, { maxEntries: 2, maxBytes: 1e9 })).rejects.toThrow(
      'ARCHIVE_TOO_LARGE'
    )
    expect(existsSync(dest)).toBe(false)
  })

  it('refuses a zip that inflates past the byte limit', async () => {
    const zip = zipOf({ 'zeros.bin': new Uint8Array(1_000_000) })
    await expect(extractZip(zip, dest, { maxEntries: 10, maxBytes: 1000 })).rejects.toThrow(
      'ARCHIVE_TOO_LARGE'
    )
    expect(existsSync(dest)).toBe(false)
  })

  it('refuses a file that is not a zip', async () => {
    const path = join(root, 'nao.zip')
    writeFileSync(path, 'isto não é um zip')
    await expect(extractZip(path, dest)).rejects.toThrow('BAD_ARCHIVE')
    expect(existsSync(dest)).toBe(false)
  })

  it('refuses a zip whose last part is missing, even when every entry before it is whole', async () => {
    const whole = zipSync({ 'a.txt': text('a'), 'b.txt': text('b') })
    const path = join(root, 'sem-fim.zip')
    // sobra só o que vem antes do diretório central: as entradas estão inteiras
    writeFileSync(path, whole.subarray(0, whole.length - 80))
    await expect(extractZip(path, dest)).rejects.toThrow('BAD_ARCHIVE')
    expect(existsSync(dest)).toBe(false)
  })

  it('refuses a zip cut in the middle', async () => {
    // bytes que não comprimem: o corte cai no meio dos dados de um arquivo
    const noise = (seed: number): Uint8Array =>
      Uint8Array.from(
        { length: 5000 },
        (_, i) => (i * 7919 + seed * 104729 + ((i * i) % 251)) % 256
      )
    const whole = zipSync({ 'a.txt': noise(1), 'b.txt': noise(2) })
    const path = join(root, 'cortado.zip')
    writeFileSync(path, whole.subarray(0, Math.floor(whole.length / 2)))
    await expect(extractZip(path, dest)).rejects.toThrow('BAD_ARCHIVE')
    expect(existsSync(dest)).toBe(false)
  })
})
