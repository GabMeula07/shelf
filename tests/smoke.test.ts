import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'

test('node:sqlite está disponível', () => {
  const db = new DatabaseSync(':memory:')
  const row = db.prepare('SELECT 1 AS x').get() as { x: number }
  expect(row.x).toBe(1)
  db.close()
})
