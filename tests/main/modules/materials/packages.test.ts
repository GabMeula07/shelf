import { describe, expect, it } from 'vitest'
import type { CatalogMaterial } from '../../../../src/main/modules/catalog'
import { groupPackages } from '../../../../src/main/modules/materials/packages'

const row = (id: string, messageId: number, fileName: string, sizeBytes = 10): CatalogMaterial => ({
  id,
  messageId,
  fileName,
  sizeBytes
})

describe('groupPackages', () => {
  it('joins numbered parts into one zip package, in numeric order', () => {
    const [pkg, ...rest] = groupPackages([
      row('c', 3, 'a.zip.003', 5),
      row('a', 1, 'a.zip.001', 10),
      row('b', 2, 'a.zip.002', 7)
    ])
    expect(rest).toEqual([])
    expect(pkg).toMatchObject({ id: 'a', name: 'a.zip', kind: 'zip', sizeBytes: 22 })
    expect(pkg.parts.map((p) => p.fileName)).toEqual(['a.zip.001', 'a.zip.002', 'a.zip.003'])
  })

  it('classifies rar and 7z as archive and anything else as file', () => {
    const kinds = groupPackages([
      row('1', 1, 'x.rar.001'),
      row('2', 2, 'x.rar.002'),
      row('3', 3, 'y.7z'),
      row('4', 4, 'guia.pdf')
    ]).map((p) => [p.name, p.kind, p.parts.length])
    expect(kinds).toEqual([
      ['x.rar', 'archive', 2],
      ['y.7z', 'archive', 1],
      ['guia.pdf', 'file', 1]
    ])
  })

  it('ignores the case of the extension but keeps the original name', () => {
    const [pkg] = groupPackages([row('1', 1, 'A.ZIP.001'), row('2', 2, 'A.ZIP.002')])
    expect(pkg).toMatchObject({ name: 'A.ZIP', kind: 'zip' })
    expect(pkg.parts).toHaveLength(2)
  })

  it('treats a numeric suffix on an unknown extension as a file package', () => {
    expect(groupPackages([row('1', 1, 'dados.001')])).toMatchObject([
      { name: 'dados', kind: 'file' }
    ])
  })

  it('keeps duplicate part numbers, ordered by message', () => {
    const [pkg] = groupPackages([row('b', 9, 'a.zip.002'), row('a', 4, 'a.zip.002')])
    expect(pkg.parts.map((p) => p.id)).toEqual(['a', 'b'])
  })

  it('orders packages by their first message', () => {
    const names = groupPackages([
      row('1', 5, 'z.pdf'),
      row('2', 1, 'b.zip.001'),
      row('3', 9, 'b.zip.002')
    ]).map((p) => p.name)
    expect(names).toEqual(['b.zip', 'z.pdf'])
  })
})
