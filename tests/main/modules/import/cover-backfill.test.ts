import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  CatalogRepository,
  CoverStore,
  type CoursePeer
} from '../../../../src/main/modules/catalog'
import { classify } from '../../../../src/main/modules/course-structure'
import { CoverBackfill } from '../../../../src/main/modules/import/cover-backfill'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { video } from '../../../fixtures/messages'

const peer: CoursePeer = { kind: 'channel', id: '1', accessHash: '2' }
let dir: string
let db: Db
let catalog: CatalogRepository
let covers: CoverStore
let courseId: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'backfill-'))
  db = openDatabase(':memory:')
  catalog = new CatalogRepository(db)
  covers = new CoverStore(join(dir, 'covers'))
  courseId = catalog.saveImportedCourse(peer, 'Curso', classify([video(1, 'Aula')]), 1)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const make = (chatPhoto: () => Promise<Buffer | null>): CoverBackfill =>
  new CoverBackfill({ chatPhoto }, catalog, covers, () => 7)

it('stores the photo of a course that has none', async () => {
  const chatPhoto = vi.fn(async () => Buffer.from('img'))
  await expect(make(chatPhoto).run()).resolves.toBe(1)
  expect(chatPhoto).toHaveBeenCalledWith(peer)
  expect(existsSync(join(dir, 'covers', `${courseId}.jpg`))).toBe(true)
  expect(catalog.listCourses()[0].coverPath).toBe(join(dir, 'covers', `${courseId}.jpg`))
})

it('records the attempt when there is no photo, and does not retry', async () => {
  const chatPhoto = vi.fn(async () => null)
  const backfill = make(chatPhoto)
  await expect(backfill.run()).resolves.toBe(0)
  await backfill.run()
  expect(chatPhoto).toHaveBeenCalledTimes(1)
  expect(catalog.listCourses()[0].coverPath).toBeNull()
})

it('runs once when called twice at the same time', async () => {
  const chatPhoto = vi.fn(async () => Buffer.from('img'))
  const backfill = make(chatPhoto)
  await Promise.all([backfill.run(), backfill.run()])
  expect(chatPhoto).toHaveBeenCalledTimes(1)
})

it('keeps a course pending when the fetch fails, so it is retried later', async () => {
  const chatPhoto = vi.fn(async (): Promise<Buffer | null> => {
    throw new Error('offline')
  })
  const backfill = make(chatPhoto)
  await expect(backfill.run()).resolves.toBe(0)
  expect(catalog.coursesWithoutCover()).toHaveLength(1)
  chatPhoto.mockResolvedValue(Buffer.from('img') as never)
  await expect(backfill.run()).resolves.toBe(1)
})
