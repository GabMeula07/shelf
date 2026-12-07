import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { paths } from '../../../src/main/platform/paths'

const USER_DATA = join('/', 'tmp', 'user-data')

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error(`caminho inesperado: ${name}`)
      return USER_DATA
    }
  }
}))

test('deriva banco, cache e segredos de userData', () => {
  expect(paths.userData()).toBe(USER_DATA)
  expect(paths.db()).toBe(join(USER_DATA, 'library.db'))
  expect(paths.cacheDir()).toBe(join(USER_DATA, 'cache'))
  expect(paths.coversDir()).toBe(join(USER_DATA, 'covers'))
  expect(paths.secrets()).toBe(join(USER_DATA, 'secrets.bin'))
})
