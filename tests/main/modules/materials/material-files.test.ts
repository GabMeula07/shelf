import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CourseStructure } from '../../../../src/main/modules/catalog'
import { MaterialFiles, effectiveLink } from '../../../../src/main/modules/materials/material-files'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'

const course = { kind: 'course', id: 'c1' } as const
const aula = { kind: 'lesson', id: 'l1' } as const
const secao = { kind: 'node', id: 'n1' } as const

let db: Db
let files: MaterialFiles

beforeEach(() => {
  db = openDatabase(':memory:')
  files = new MaterialFiles(db)
})
afterEach(() => db.close())

describe('MaterialFiles', () => {
  it('stores the files of a package and lists them by course', () => {
    files.replaceFiles('c1', 'a.zip', [
      { relPath: 'a/1.pdf', link: aula },
      { relPath: 'b.txt', link: course }
    ])
    files.replaceFiles('c2', 'x.zip', [{ relPath: 'z.txt', link: course }])
    expect(
      files.listByCourse('c1').map((f) => [f.packageName, f.relPath, f.link, f.linkedBy])
    ).toEqual([
      ['a.zip', 'a/1.pdf', aula, 'rule'],
      ['a.zip', 'b.txt', course, 'rule']
    ])
  })

  it('knows where a package was extracted only after markReady', () => {
    expect(files.readyDir('c1', 'a.zip')).toBeNull()
    files.markReady('c1', 'a.zip', '/dados/c1/a')
    expect(files.readyDir('c1', 'a.zip')).toBe('/dados/c1/a')
  })

  it('gets a file by id and finds files by link target', () => {
    files.replaceFiles('c1', 'a.zip', [
      { relPath: '1.pdf', link: aula },
      { relPath: '2.pdf', link: secao },
      { relPath: '3.pdf', link: course }
    ])
    const [first] = files.listByCourse('c1')
    expect(files.get(first.id)).toEqual(first)
    expect(files.get('x')).toBeNull()
    expect(files.forTargets('c1', [aula, secao]).map((f) => f.relPath)).toEqual(['1.pdf', '2.pdf'])
    expect(files.forTargets('c1', [])).toEqual([])
  })

  it('keeps manual links and file ids when the package is extracted again', () => {
    files.replaceFiles('c1', 'a.zip', [
      { relPath: '1.pdf', link: course },
      { relPath: '2.pdf', link: course },
      { relPath: 'sumiu.pdf', link: course }
    ])
    const byPath = (): Record<string, string> =>
      Object.fromEntries(files.listByCourse('c1').map((f) => [f.relPath, f.id]))
    const before = byPath()
    files.setManualLink(before['1.pdf'], secao)
    files.setManualLink(before['sumiu.pdf'], secao)

    files.replaceFiles('c1', 'a.zip', [
      { relPath: '1.pdf', link: aula },
      { relPath: '2.pdf', link: aula },
      { relPath: 'novo.pdf', link: course }
    ])

    const after = files.listByCourse('c1')
    expect(after.map((f) => [f.relPath, f.link, f.linkedBy])).toEqual([
      ['1.pdf', secao, 'manual'],
      ['2.pdf', aula, 'rule'],
      ['novo.pdf', course, 'rule']
    ])
    expect(byPath()['1.pdf']).toBe(before['1.pdf'])
    expect(byPath()['2.pdf']).toBe(before['2.pdf'])
  })

  it('does not touch the files of another package', () => {
    files.replaceFiles('c1', 'a.zip', [{ relPath: '1.pdf', link: course }])
    files.replaceFiles('c1', 'b.zip', [{ relPath: '1.pdf', link: course }])
    files.replaceFiles('c1', 'a.zip', [])
    expect(files.listByCourse('c1').map((f) => f.packageName)).toEqual(['b.zip'])
  })
})

describe('effectiveLink', () => {
  const structure: CourseStructure = {
    id: 'c1',
    title: 'Curso',
    strategy: 'guide',
    speed: 1,
    modules: [
      {
        id: 'n1',
        kind: 'module',
        number: '01',
        title: 'M',
        lessons: [{ id: 'l1', code: null, number: '1.1', title: 'A', durationSec: 1 }],
        children: []
      }
    ],
    unassigned: [{ id: 'l2', code: null, number: null, title: 'B', durationSec: 1 }]
  }
  const stored = (link: { kind: 'lesson' | 'node' | 'course'; id: string }): never =>
    ({ link }) as never

  it('keeps a link whose target still exists', () => {
    expect(effectiveLink(stored(aula), structure)).toEqual(aula)
    expect(effectiveLink(stored(secao), structure)).toEqual(secao)
    expect(effectiveLink(stored({ kind: 'lesson', id: 'l2' }), structure)).toEqual({
      kind: 'lesson',
      id: 'l2'
    })
    expect(effectiveLink(stored(course), structure)).toEqual(course)
  })

  it('falls back to the course when the lesson or node is gone', () => {
    expect(effectiveLink(stored({ kind: 'lesson', id: 'sumiu' }), structure)).toEqual(course)
    expect(effectiveLink(stored({ kind: 'node', id: 'sumiu' }), structure)).toEqual(course)
  })
})
