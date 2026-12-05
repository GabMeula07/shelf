import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '../../../src/main/platform/db/database'
import { Settings } from '../../../src/main/platform/settings'

let db: Db
let settings: Settings

beforeEach(() => {
  db = openDatabase(':memory:')
  settings = new Settings(db)
})

afterEach(() => {
  db.close()
})

describe('Settings', () => {
  it('stores settings', () => {
    expect(settings.get('k')).toBeNull()
    settings.set('k', 'a')
    settings.set('k', 'b')
    expect(settings.get('k')).toBe('b')
  })
})
