import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CoverStore } from '../../../../src/main/modules/catalog'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'covers-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('saves a cover and reads it back as a data URL', () => {
  const store = new CoverStore(join(dir, 'covers'))
  const path = store.save('c1', Buffer.from('img'))
  expect(path).toBe(join(dir, 'covers', 'c1.jpg'))
  expect(existsSync(path)).toBe(true)
  expect(store.dataUrl(path)).toBe(
    `data:image/jpeg;base64,${Buffer.from('img').toString('base64')}`
  )
})

it('has no data URL without a path or when the file is gone', () => {
  const store = new CoverStore(dir)
  expect(store.dataUrl(null)).toBeNull()
  expect(store.dataUrl(join(dir, 'missing.jpg'))).toBeNull()
})
