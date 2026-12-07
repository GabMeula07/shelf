import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { CatalogRepository, type ImportedLesson } from '../../../../src/main/modules/catalog'
import { Materials } from '../../../../src/main/modules/materials'
import type { TelegramGateway } from '../../../../src/main/modules/telegram'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'

const BLOCK = 1048576
const text = (s: string): Uint8Array => new TextEncoder().encode(s)

const lesson = (messageId: number, number: string): ImportedLesson => ({
  messageId,
  code: null,
  number,
  title: `Título ${number}`,
  durationSec: 1,
  sizeBytes: 1,
  mimeType: 'video/mp4',
  classifiedBy: 'guide'
})

// 4.2 está na seção 03 do módulo 02; 9.9 não tem módulo
const COURSE = {
  strategy: 'guide' as const,
  modules: [
    {
      kind: 'module' as const,
      number: '02',
      title: 'Ferramentas',
      lessons: [],
      children: [
        {
          kind: 'section' as const,
          number: '03',
          title: 'MCPs na prática',
          children: [],
          lessons: [lesson(5, '4.2')]
        }
      ]
    }
  ],
  unassigned: [lesson(6, '9.9')],
  materials: [
    { messageId: 101, code: 'Doc001', fileName: 'pacote.zip.001', sizeBytes: 1 },
    { messageId: 102, code: null, fileName: 'pacote.zip.002', sizeBytes: 1 },
    { messageId: 103, code: null, fileName: 'pacote.zip.003', sizeBytes: 1 },
    { messageId: 111, code: null, fileName: 'guia.pdf', sizeBytes: 1 },
    { messageId: 112, code: null, fileName: 'livro.rar', sizeBytes: 1 }
  ]
}

const ZIP = zipSync({
  '4.2 - MCPs.pdf': text('pdf'),
  '02 - Ferramentas/03 - MCPs na prática/exercicios.txt': text('ex'),
  'leia-me.txt': text('oi')
})

let root: string
let dest: string
let tmp: string
let db: Db
let catalog: CatalogRepository
let courseId: string
let data: Map<number, Buffer>
let materials: Materials
let openMedia: Mock<TelegramGateway['openMedia']>

const split = (buffer: Uint8Array, parts: number): Buffer[] => {
  const size = Math.ceil(buffer.length / parts)
  return Array.from({ length: parts }, (_, i) =>
    Buffer.from(buffer.subarray(i * size, (i + 1) * size))
  )
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'materials-'))
  dest = join(root, 'dados')
  tmp = join(root, 'tmp')
  mkdirSync(tmp)
  db = openDatabase(':memory:')
  catalog = new CatalogRepository(db)
  courseId = catalog.saveImportedCourse(
    { kind: 'chat', id: '1', accessHash: null },
    'C',
    COURSE,
    112
  )
  const [a, b, c] = split(ZIP, 3)
  data = new Map([
    [101, a],
    [102, b],
    [103, c],
    [111, Buffer.from('um pdf')],
    [112, Buffer.from('um rar')]
  ])
  openMedia = vi.fn<TelegramGateway['openMedia']>(async (_peer, messageId) => {
    const bytes = data.get(messageId) as Buffer
    return {
      sizeBytes: bytes.length,
      mimeType: 'application/octet-stream',
      fetchBlock: async (index: number) => bytes.subarray(index * BLOCK, (index + 1) * BLOCK)
    }
  })
  materials = new Materials({ db, catalog, gateway: { openMedia }, rootDir: dest, tmpDir: tmp })
})

afterEach(() => {
  materials.stop()
  db.close()
  rmSync(root, { recursive: true, force: true })
})

const pkg = (name: string): { id: string; state: string } => {
  const found = materials.list(courseId).packages.find((p) => p.name === name)
  if (!found) throw new Error(`sem pacote ${name}`)
  return found
}
const ready = async (name: string): Promise<void> => {
  materials.download(courseId, pkg(name).id)
  await vi.waitFor(() => expect(pkg(name).state).toBe('ready'))
}

describe('Materials.list e download', () => {
  it('starts every package pending, with no files, and downloads nothing by itself', () => {
    const { packages, files } = materials.list(courseId)
    expect(packages.map((p) => [p.name, p.kind, p.parts, p.state])).toEqual([
      ['pacote.zip', 'zip', 3, 'pending'],
      ['guia.pdf', 'file', 1, 'pending'],
      ['livro.rar', 'archive', 1, 'pending']
    ])
    expect(files).toEqual([])
    expect(openMedia).not.toHaveBeenCalled()
  })

  it('downloads the three parts, extracts and links each file by rule', async () => {
    await ready('pacote.zip')
    const { files } = materials.list(courseId)
    const view = Object.fromEntries(files.map((f) => [f.relPath, f.link]))
    const section = catalog.getCourseStructure(courseId).modules[0].children[0]
    const lessonId = section.lessons[0].id
    expect(view['4.2 - MCPs.pdf']).toEqual({
      kind: 'lesson',
      id: lessonId,
      label: 'Aula 4.2 · Título 4.2'
    })
    expect(view['02 - Ferramentas/03 - MCPs na prática/exercicios.txt']).toEqual({
      kind: 'node',
      id: section.id,
      label: '03 · MCPs na prática'
    })
    expect(view['leia-me.txt']).toMatchObject({ kind: 'course', label: 'Materiais do curso' })
    expect(files.every((f) => f.linkedBy === 'rule' && f.packageName === 'pacote.zip')).toBe(true)
    expect(readdirSync(tmp)).toEqual([])
  })

  it('keeps a pdf and a rar as plain files, linked by their name', async () => {
    await ready('guia.pdf')
    await ready('livro.rar')
    const { files } = materials.list(courseId)
    expect(files.map((f) => [f.packageName, f.relPath, f.link.kind])).toEqual([
      ['guia.pdf', 'guia.pdf', 'course'],
      ['livro.rar', 'livro.rar', 'course']
    ])
    expect(existsSync(materials.resolve(files[1].id, 'file'))).toBe(true)
  })

  it('marks the package failed when a part fails and leaves nothing on disk, then retries', async () => {
    openMedia.mockImplementationOnce(async () => {
      throw new Error('OFFLINE')
    })
    materials.download(courseId, pkg('pacote.zip').id)
    await vi.waitFor(() => expect(pkg('pacote.zip').state).toBe('failed'))
    expect(materials.list(courseId).files).toEqual([])
    expect(readdirSync(tmp)).toEqual([])
    expect(existsSync(join(dest, courseId, 'pacote.zip'))).toBe(false)
    await ready('pacote.zip')
  })

  it('marks the package failed when the zip is corrupt', async () => {
    data.set(103, Buffer.from('lixo'))
    materials.download(courseId, pkg('pacote.zip').id)
    await vi.waitFor(() => expect(pkg('pacote.zip').state).toBe('failed'))
    expect(readdirSync(tmp)).toEqual([])
    expect(existsSync(join(dest, courseId, 'pacote.zip'))).toBe(false)
  })

  it('runs the downloads one at a time, in the order they were asked', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    openMedia.mockImplementationOnce(async (_peer, messageId) => {
      await gate
      const bytes = data.get(messageId) as Buffer
      return { sizeBytes: bytes.length, mimeType: '', fetchBlock: async () => bytes }
    })
    materials.download(courseId, pkg('guia.pdf').id)
    materials.download(courseId, pkg('livro.rar').id)
    await vi.waitFor(() => expect(openMedia).toHaveBeenCalledTimes(1))
    expect(pkg('guia.pdf').state).toBe('downloading')
    expect(pkg('livro.rar').state).toBe('downloading')
    expect(openMedia).toHaveBeenCalledTimes(1)
    release()
    await vi.waitFor(() => expect(pkg('livro.rar').state).toBe('ready'))
    expect(openMedia.mock.calls.map((call) => call[1])).toEqual([111, 112])
  })

  it('does not download a package that is ready, and refuses an unknown id', async () => {
    await ready('guia.pdf')
    const calls = openMedia.mock.calls.length
    materials.download(courseId, pkg('guia.pdf').id)
    expect(openMedia.mock.calls.length).toBe(calls)
    expect(() => materials.download(courseId, 'x')).toThrow('MATERIAL_NOT_FOUND')
  })
})

describe('Materials.forLesson', () => {
  it('groups lesson, section, module and course files, in that order', async () => {
    await ready('pacote.zip')
    const section = catalog.getCourseStructure(courseId).modules[0].children[0]
    const [file] = materials.list(courseId).files.filter((f) => f.relPath === 'leia-me.txt')
    materials.link(file.id, {
      kind: 'node',
      id: catalog.getCourseStructure(courseId).modules[0].id
    })
    const groups = materials.forLesson(section.lessons[0].id)
    expect(groups.map((g) => [g.scope, g.label, g.files.map((f) => f.relPath)])).toEqual([
      ['lesson', 'Aula 4.2 · Título 4.2', ['4.2 - MCPs.pdf']],
      ['section', '03 · MCPs na prática', ['02 - Ferramentas/03 - MCPs na prática/exercicios.txt']],
      ['module', '02 · Ferramentas', ['leia-me.txt']]
    ])
  })

  it('gives a lesson without a module only its own files and the course ones', async () => {
    await ready('guia.pdf')
    const [unassigned] = catalog.getCourseStructure(courseId).unassigned
    expect(materials.forLesson(unassigned.id).map((g) => g.scope)).toEqual(['course'])
  })

  it('refuses an unknown lesson', () => {
    expect(() => materials.forLesson('x')).toThrow('lesson not found: x')
  })
})

describe('Materials.link', () => {
  it('keeps a manual link when the package is extracted again', async () => {
    await ready('pacote.zip')
    const [file] = materials.list(courseId).files.filter((f) => f.relPath === 'leia-me.txt')
    const section = catalog.getCourseStructure(courseId).modules[0].children[0]
    materials.link(file.id, { kind: 'node', id: section.id })
    db.run('DELETE FROM material_packages')
    await ready('pacote.zip')
    const again = materials.list(courseId).files.find((f) => f.relPath === 'leia-me.txt')
    expect(again).toMatchObject({
      id: file.id,
      linkedBy: 'manual',
      link: { kind: 'node', id: section.id }
    })
  })

  it('refuses an unknown file or target', async () => {
    await ready('guia.pdf')
    const [file] = materials.list(courseId).files
    expect(() => materials.link('x', { kind: 'course', id: courseId })).toThrow(
      'MATERIAL_NOT_FOUND'
    )
    expect(() => materials.link(file.id, { kind: 'lesson', id: 'x' })).toThrow('MATERIAL_NOT_FOUND')
    expect(() => materials.link(file.id, { kind: 'course', id: 'outro' })).toThrow(
      'MATERIAL_NOT_FOUND'
    )
  })

  it('shows a file linked to a deleted section under the course', async () => {
    await ready('pacote.zip')
    const section = catalog.getCourseStructure(courseId).modules[0].children[0]
    const lessonId = section.lessons[0].id
    db.run('UPDATE lessons SET node_id = NULL WHERE node_id = ?', section.id)
    db.run('DELETE FROM nodes WHERE id = ?', section.id)
    const { files } = materials.list(courseId)
    const exercises = files.find((f) => f.relPath.endsWith('exercicios.txt'))
    expect(exercises?.link).toEqual({ kind: 'course', id: courseId, label: 'Materiais do curso' })
    expect(materials.forLesson(lessonId).map((g) => g.scope)).toEqual(['lesson', 'course'])
  })
})

describe('Materials.resolve', () => {
  it('returns paths inside the package folder', async () => {
    await ready('pacote.zip')
    const file = materials.list(courseId).files.find((f) => f.relPath === 'leia-me.txt')!
    const path = materials.resolve(file.id, 'file')
    expect(path).toBe(join(dest, courseId, 'pacote.zip', 'leia-me.txt'))
    expect(existsSync(path)).toBe(true)
    expect(materials.resolve(file.id, 'folder')).toBe(join(dest, courseId, 'pacote.zip'))
  })

  it('refuses an unknown id and a path that leaves the package folder', async () => {
    await ready('pacote.zip')
    const file = materials.list(courseId).files[0]
    expect(() => materials.resolve('x', 'file')).toThrow('MATERIAL_NOT_FOUND')
    db.run("UPDATE material_files SET rel_path = '../../x' WHERE id = ?", file.id)
    expect(() => materials.resolve(file.id, 'file')).toThrow('MATERIAL_NOT_FOUND')
  })
})
