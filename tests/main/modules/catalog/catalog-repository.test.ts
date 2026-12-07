import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogRepository, readingOrder } from '../../../../src/main/modules/catalog'
import { classify } from '../../../../src/main/modules/course-structure'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import type { CoursePeer, ImportedLesson } from '../../../../src/main/modules/catalog'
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
let courseId: string

beforeEach(() => {
  db = openDatabase(':memory:')
  repo = new CatalogRepository(db)
  courseId = repo.saveImportedCourse(peer, 'Curso Exemplo', course, 12)
})

afterEach(() => db.close())

describe('catalog repository', () => {
  it('monta a estrutura com módulos, seções e aulas em ordem, sem progresso', () => {
    const structure = repo.getCourseStructure(courseId)
    expect(structure).toMatchObject({
      id: courseId,
      title: 'Curso Exemplo',
      strategy: 'guide',
      speed: 1
    })
    type Shaped = { kind: string; number: string | null; title: string }
    const shape = (n: {
      kind: string
      number: string | null
      title: string
      lessons: { code: string | null }[]
      children: Shaped[]
    }): unknown => [
      n.kind,
      n.number,
      n.title,
      n.lessons.map((l) => l.code),
      (n.children as (typeof n)[]).map(shape)
    ]
    expect(structure.modules.map(shape)).toEqual(course.modules.map(shape))
    expect(structure.unassigned.map((l) => l.title)).toEqual(['Aula extra'])
    const first = readingOrder(structure)[0]
    expect(Object.keys(first).sort()).toEqual(['code', 'durationSec', 'id', 'number', 'title'])
  })

  it('lists courses with lessons in reading order', () => {
    const [summary] = repo.listCourses()
    expect(summary).toMatchObject({ id: courseId, title: 'Curso Exemplo' })
    expect(summary.lessons).toEqual(readingOrder(repo.getCourseStructure(courseId)))
  })

  it('reads a lesson with its peer and media data', () => {
    const lesson = repo.getCourseStructure(courseId).unassigned[0]
    expect(repo.getLesson(lesson.id)).toMatchObject({
      id: lesson.id,
      courseId,
      peer,
      messageId: 9,
      title: 'Aula extra'
    })
    repo.setLessonDuration(lesson.id, 99)
    expect(repo.getLesson(lesson.id).durationSec).toBe(99)
  })

  it('throws for unknown ids', () => {
    expect(() => repo.getCourseStructure('x')).toThrow('course not found: x')
    expect(() => repo.getLesson('y')).toThrow('lesson not found: y')
  })

  it('setCourseSpeed ignora curso desconhecido', () => {
    expect(() => repo.setCourseSpeed('nope', 2)).not.toThrow()
    repo.setCourseSpeed(courseId, 1.5)
    expect(repo.getCourseStructure(courseId).speed).toBe(1.5)
  })

  it('rolls back a failed import', () => {
    const broken = structuredClone(course)
    broken.unassigned[0].title = null as unknown as string
    expect(() => repo.saveImportedCourse(peer, 'Quebrado', broken, 1)).toThrow()
    expect(repo.listCourses().map((c) => c.title)).toEqual(['Curso Exemplo'])
  })

  describe('find course by peer', () => {
    it('matches kind and id, ignoring the access hash', () => {
      expect(repo.findCourseByPeer({ ...peer, accessHash: null })).toBe(courseId)
    })

    it('returns null for another id or kind', () => {
      expect(repo.findCourseByPeer({ ...peer, id: '999' })).toBeNull()
      expect(repo.findCourseByPeer({ ...peer, kind: 'chat' })).toBeNull()
    })
  })

  it('finds a basic group course stored with kind chat', () => {
    // peer_json gravado antes da fase 5: grupos básicos usam kind 'chat'
    const group = { kind: 'chat' as const, id: '7', accessHash: null }
    const id = repo.saveImportedCourse(group, 'Grupo', course, 12)
    expect(repo.findCourseByPeer(group)).toBe(id)
  })

  describe('capa', () => {
    it('lists courses without a cover or a recorded attempt', () => {
      expect(repo.coursesWithoutCover()).toEqual([{ id: courseId, peer }])
      expect(repo.listCourses()[0].coverPath).toBeNull()
    })

    it('stores the cover and stops listing the course', () => {
      repo.setCover(courseId, '/x/c.jpg', 5)
      expect(repo.listCourses()[0].coverPath).toBe('/x/c.jpg')
      expect(repo.coursesWithoutCover()).toEqual([])
    })

    it('records a failed attempt so it is not retried', () => {
      repo.setCover(courseId, null, 5)
      expect(repo.listCourses()[0].coverPath).toBeNull()
      expect(repo.coursesWithoutCover()).toEqual([])
    })

    it('saves the cover path with an imported course', () => {
      const id = repo.saveImportedCourse(
        { kind: 'channel', id: '9', accessHash: '1' },
        'Outro',
        course,
        12,
        { path: '/y.jpg' }
      )
      expect(repo.listCourses().find((c) => c.id === id)?.coverPath).toBe('/y.jpg')
    })
  })
})

describe('leituras para materiais', () => {
  const lesson = (messageId: number, number: string): ImportedLesson => ({
    messageId,
    code: null,
    number,
    title: `Aula ${number}`,
    durationSec: 1,
    sizeBytes: 1,
    mimeType: 'video/mp4',
    classifiedBy: 'guide'
  })

  const saved = (): string =>
    repo.saveImportedCourse(
      { kind: 'chat', id: '77', accessHash: null },
      'Com materiais',
      {
        strategy: 'guide',
        modules: [
          {
            kind: 'module',
            number: '02',
            title: 'Ferramentas',
            children: [
              {
                kind: 'section',
                number: '03',
                title: 'MCPs',
                children: [],
                lessons: [lesson(5, '4.2')]
              }
            ],
            lessons: []
          }
        ],
        unassigned: [lesson(6, '9.9')],
        materials: [
          { messageId: 30, code: 'Doc002', fileName: 'b.zip.001', sizeBytes: 20 },
          { messageId: 20, code: 'Doc001', fileName: 'a.pdf', sizeBytes: 10 }
        ]
      },
      30
    )

  it('listMaterials devolve os materiais na ordem das mensagens', () => {
    const id = saved()
    expect(
      repo
        .listMaterials(id)
        .map(({ messageId, fileName, sizeBytes }) => ({ messageId, fileName, sizeBytes }))
    ).toEqual([
      { messageId: 20, fileName: 'a.pdf', sizeBytes: 10 },
      { messageId: 30, fileName: 'b.zip.001', sizeBytes: 20 }
    ])
    expect(repo.listMaterials(courseId)).toEqual([])
  })

  it('getCoursePeer devolve o chat de origem e recusa curso desconhecido', () => {
    expect(repo.getCoursePeer(saved())).toEqual({ kind: 'chat', id: '77', accessHash: null })
    expect(() => repo.getCoursePeer('x')).toThrow('course not found: x')
  })

  it('lessonPath sobe da seção ao módulo; aula sem módulo não tem nós', () => {
    const id = saved()
    const structure = repo.getCourseStructure(id)
    const [module] = structure.modules
    const [section] = module.children
    expect(repo.lessonPath(section.lessons[0].id)).toEqual({
      courseId: id,
      nodeIds: [section.id, module.id]
    })
    expect(repo.lessonPath(structure.unassigned[0].id)).toEqual({ courseId: id, nodeIds: [] })
    expect(() => repo.lessonPath('x')).toThrow('lesson not found: x')
  })
})
