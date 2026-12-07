import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogRepository, CourseOrganizer } from '../../../../src/main/modules/catalog'
import type { CoursePeer, StructureNode } from '../../../../src/main/modules/catalog'
import { classify } from '../../../../src/main/modules/course-structure'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { CAP_F001, CAP_F058, GUIDE_EXEMPLO, textMsg, video } from '../../../fixtures/messages'

const peer: CoursePeer = { kind: 'channel', id: '123', accessHash: '456' }
const course = classify([
  textMsg(1, GUIDE_EXEMPLO),
  video(9, 'Aula extra'),
  video(10, CAP_F001),
  video(11, CAP_F058),
  video(12, '#F005 O que é Python')
])

let db: Db
let repo: CatalogRepository
let organizer: CourseOrganizer
let courseId: string

beforeEach(() => {
  db = openDatabase(':memory:')
  repo = new CatalogRepository(db)
  organizer = new CourseOrganizer(db)
  courseId = repo.saveImportedCourse(peer, 'Curso Exemplo', course, 12)
})

afterEach(() => db.close())

const flat = (nodes: StructureNode[]): StructureNode[] =>
  nodes.flatMap((node) => [node, ...flat(node.children)])
const anyNode = (): StructureNode => flat(repo.getCourseStructure(courseId).modules)[0]
const anyLesson = (): { id: string; title: string; code: string | null; number: string | null } => {
  const s = repo.getCourseStructure(courseId)
  return [...flat(s.modules).flatMap((n) => n.lessons), ...s.unassigned][0]
}
const row = <T>(sql: string, ...params: string[]): T => db.get<T>(sql, ...params) as T

describe('renameNode', () => {
  it('troca o título, tira as pontas e liga title_locked', () => {
    const node = anyNode()
    organizer.renameNode(node.id, '  Novo nome  ')
    expect(
      row<{ title: string; title_locked: number }>('SELECT * FROM nodes WHERE id = ?', node.id)
    ).toMatchObject({ title: 'Novo nome', title_locked: 1 })
  })

  it('recusa título vazio ou longo demais sem gravar', () => {
    const node = anyNode()
    expect(() => organizer.renameNode(node.id, '   ')).toThrow('INVALID_TITLE')
    expect(() => organizer.renameNode(node.id, 'a'.repeat(201))).toThrow('INVALID_TITLE')
    expect(row<{ title: string }>('SELECT title FROM nodes WHERE id = ?', node.id).title).toBe(
      node.title
    )
  })

  it('lança NODE_NOT_FOUND para um id desconhecido', () => {
    expect(() => organizer.renameNode('nope', 'x')).toThrow('NODE_NOT_FOUND')
  })
})

describe('renameLesson', () => {
  it('troca só o título e liga title_locked, sem mexer em código, número nem ord', () => {
    const lesson = anyLesson()
    const before = row<{ ord: number }>('SELECT ord FROM lessons WHERE id = ?', lesson.id)
    organizer.renameLesson(lesson.id, ' Aula limpa ')
    expect(
      row<Record<string, unknown>>('SELECT * FROM lessons WHERE id = ?', lesson.id)
    ).toMatchObject({
      title: 'Aula limpa',
      title_locked: 1,
      code: lesson.code,
      number: lesson.number,
      ord: before.ord
    })
  })

  it('recusa título inválido e aula desconhecida', () => {
    const lesson = anyLesson()
    expect(() => organizer.renameLesson(lesson.id, '')).toThrow('INVALID_TITLE')
    expect(() => organizer.renameLesson('nope', 'x')).toThrow('lesson not found: nope')
  })
})

describe('createModule', () => {
  it('cria um módulo vazio no fim, marcado como do usuário', () => {
    const before = repo.getCourseStructure(courseId).modules.length
    const id = organizer.createModule(courseId, ' Meu módulo ')
    const modules = repo.getCourseStructure(courseId).modules
    expect(modules).toHaveLength(before + 1)
    expect(modules.at(-1)).toMatchObject({ id, kind: 'module', title: 'Meu módulo', lessons: [] })
    expect(row<Record<string, unknown>>('SELECT * FROM nodes WHERE id = ?', id)).toMatchObject({
      parent_id: null,
      ord: before,
      title_locked: 1,
      position_locked: 1
    })
  })

  it('recusa título inválido e curso desconhecido', () => {
    expect(() => organizer.createModule(courseId, ' ')).toThrow('INVALID_TITLE')
    expect(() => organizer.createModule('nope', 'x')).toThrow('course not found: nope')
  })
})
