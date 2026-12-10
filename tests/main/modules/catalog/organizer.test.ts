import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogRepository, CourseOrganizer } from '../../../../src/main/modules/catalog'
import type {
  CoursePeer,
  CourseStructure,
  ImportedLesson,
  ImportedNode,
  StructureNode
} from '../../../../src/main/modules/catalog'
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

describe('renameCourse', () => {
  it('troca o título, tira as pontas e preserva o restante do curso', () => {
    repo.setCourseSpeed(courseId, 1.5)
    repo.setCover(courseId, '/tmp/cover.jpg', 100)
    const beforeStructure = repo.getCourseStructure(courseId)

    organizer.renameCourse(courseId, '  Python Completo  ')

    expect(
      row<{ title: string; speed: number; cover_path: string | null }>(
        'SELECT title, speed, cover_path FROM courses WHERE id = ?',
        courseId
      )
    ).toEqual({
      title: 'Python Completo',
      speed: 1.5,
      cover_path: '/tmp/cover.jpg'
    })
    expect(repo.listCourses()[0].title).toBe('Python Completo')
    expect(repo.getCourseStructure(courseId)).toEqual({
      ...beforeStructure,
      title: 'Python Completo'
    })
  })

  it('recusa título vazio ou longo demais sem gravar', () => {
    expect(() => organizer.renameCourse(courseId, '   ')).toThrow('INVALID_TITLE')
    expect(() => organizer.renameCourse(courseId, 'a'.repeat(201))).toThrow('INVALID_TITLE')
    expect(row<{ title: string }>('SELECT title FROM courses WHERE id = ?', courseId).title).toBe(
      'Curso Exemplo'
    )
  })

  it('ignora curso desconhecido sem lançar erro', () => {
    expect(() => organizer.renameCourse('nope', 'Novo título')).not.toThrow()
  })
})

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

// Um curso montado à mão: A [a1 a2 a3, seção S [s1 s2]], B [b1], C [], sem módulo [u1]
const lesson = (messageId: number, title: string): ImportedLesson => ({
  messageId,
  code: `#F${messageId}`,
  number: null,
  title,
  durationSec: 60,
  sizeBytes: 1,
  mimeType: 'video/mp4',
  classifiedBy: 'guide'
})
const node = (
  kind: 'module' | 'section',
  title: string,
  lessons: ImportedLesson[] = [],
  children: ImportedNode[] = []
): ImportedNode => ({ kind, number: null, title, lessons, children })

describe('mover e apagar', () => {
  let id: string
  beforeEach(() => {
    id = repo.saveImportedCourse(
      { kind: 'channel', id: '777', accessHash: null },
      'Manual',
      {
        strategy: 'guide',
        modules: [
          node(
            'module',
            'A',
            [lesson(101, 'a1'), lesson(102, 'a2'), lesson(103, 'a3')],
            [node('section', 'S', [lesson(104, 's1'), lesson(105, 's2')])]
          ),
          node('module', 'B', [lesson(106, 'b1')]),
          node('module', 'C')
        ],
        unassigned: [lesson(107, 'u1')],
        materials: []
      },
      107
    )
  })

  const structure = (): CourseStructure => repo.getCourseStructure(id)
  const idOf = (title: string): string =>
    (flat(structure().modules).find((n) => n.title === title) as StructureNode).id
  const lessonId = (title: string): string =>
    [...flat(structure().modules).flatMap((n) => n.lessons), ...structure().unassigned].find(
      (l) => l.title === title
    )!.id
  const titles = (n: StructureNode | undefined): string[] => n?.lessons.map((l) => l.title) ?? []
  const mod = (title: string): StructureNode | undefined =>
    flat(structure().modules).find((n) => n.title === title)
  const snapshot = (): unknown => [
    db.all('SELECT * FROM nodes ORDER BY id'),
    db.all('SELECT * FROM lessons ORDER BY id')
  ]

  describe('moveLesson', () => {
    it('reordena dentro do mesmo nó: a posição é contada antes de tirar o item', () => {
      organizer.moveLesson(lessonId('a1'), idOf('A'), 3)
      expect(titles(mod('A'))).toEqual(['a2', 'a3', 'a1'])
      organizer.moveLesson(lessonId('a1'), idOf('A'), 0)
      expect(titles(mod('A'))).toEqual(['a1', 'a2', 'a3'])
      organizer.moveLesson(lessonId('a1'), idOf('A'), 2)
      expect(titles(mod('A'))).toEqual(['a2', 'a1', 'a3'])
    })

    it('muda de nó e renumera os dois sem buracos', () => {
      organizer.moveLesson(lessonId('a2'), idOf('B'), 0)
      expect(titles(mod('A'))).toEqual(['a1', 'a3'])
      expect(titles(mod('B'))).toEqual(['a2', 'b1'])
      const ords = (nodeId: string): number[] =>
        db
          .all<{ ord: number }>('SELECT ord FROM lessons WHERE node_id = ? ORDER BY ord', nodeId)
          .map((r) => r.ord)
      expect(ords(idOf('A'))).toEqual([0, 1])
      expect(ords(idOf('B'))).toEqual([0, 1])
    })

    it('manda para "Sem módulo" com null', () => {
      organizer.moveLesson(lessonId('b1'), null, 0)
      expect(structure().unassigned.map((l) => l.title)).toEqual(['b1', 'u1'])
      expect(titles(mod('B'))).toEqual([])
    })

    it('limita a posição à faixa válida', () => {
      organizer.moveLesson(lessonId('b1'), idOf('A'), 999)
      expect(titles(mod('A'))).toEqual(['a1', 'a2', 'a3', 'b1'])
      organizer.moveLesson(lessonId('b1'), idOf('A'), -5)
      expect(titles(mod('A'))).toEqual(['b1', 'a1', 'a2', 'a3'])
    })

    it('liga position_locked só na aula movida e preserva progresso e cache', () => {
      const moved = lessonId('a1')
      db.run('INSERT INTO progress (lesson_id, position_sec, completed) VALUES (?, 12, 0)', moved)
      db.run(
        `INSERT INTO cache_entries (lesson_id, size_bytes, total_blocks, present, bytes_cached, last_access)
         VALUES (?, 1, 1, x'00', 1, 1)`,
        moved
      )
      organizer.moveLesson(moved, idOf('B'), 0)
      const locked = db.all<{ title: string }>(
        'SELECT title FROM lessons WHERE position_locked = 1'
      )
      expect(locked).toEqual([{ title: 'a1' }])
      expect(db.get('SELECT position_sec FROM progress WHERE lesson_id = ?', moved)).toEqual({
        position_sec: 12
      })
      expect(db.get('SELECT 1 AS x FROM cache_entries WHERE lesson_id = ?', moved)).toEqual({
        x: 1
      })
    })

    it('recusa nó de outro curso, sem mudar nada', () => {
      const other = repo.saveImportedCourse(
        { kind: 'channel', id: '888', accessHash: null },
        'Outro',
        { strategy: 'guide', modules: [node('module', 'X')], unassigned: [], materials: [] },
        1
      )
      const foreign = (repo.getCourseStructure(other).modules[0] as StructureNode).id
      const before = snapshot()
      expect(() => organizer.moveLesson(lessonId('a1'), foreign, 0)).toThrow('INVALID_MOVE')
      expect(snapshot()).toEqual(before)
    })
  })

  describe('moveNode', () => {
    it('reordena módulos', () => {
      organizer.moveNode(idOf('C'), null, 0)
      expect(structure().modules.map((m) => m.title)).toEqual(['C', 'A', 'B'])
    })

    it('uma seção levada à raiz vira módulo', () => {
      organizer.moveNode(idOf('S'), null, 3)
      const s = structure().modules.at(-1) as StructureNode
      expect(s).toMatchObject({ title: 'S', kind: 'module' })
      expect(titles(s)).toEqual(['s1', 's2'])
      expect(mod('A')?.children).toEqual([])
    })

    it('um módulo vazio levado para dentro de outro vira seção', () => {
      organizer.moveNode(idOf('C'), idOf('B'), 0)
      expect(mod('B')?.children.map((c) => [c.title, c.kind])).toEqual([['C', 'section']])
    })

    it('um módulo com aulas mas sem seções também pode virar seção, levando as aulas', () => {
      organizer.moveNode(idOf('B'), idOf('A'), 0)
      expect(mod('A')?.children.map((c) => c.title)).toEqual(['B', 'S'])
      expect(titles(mod('B'))).toEqual(['b1'])
    })

    it('recusa módulo com seções dentro de outro, sem mudar nada', () => {
      const before = snapshot()
      expect(() => organizer.moveNode(idOf('A'), idOf('B'), 0)).toThrow('INVALID_MOVE')
      expect(snapshot()).toEqual(before)
    })

    it('recusa mover para dentro de seção, de si mesmo ou de outro curso', () => {
      const before = snapshot()
      expect(() => organizer.moveNode(idOf('C'), idOf('S'), 0)).toThrow('INVALID_MOVE')
      expect(() => organizer.moveNode(idOf('C'), idOf('C'), 0)).toThrow('INVALID_MOVE')
      expect(() => organizer.moveNode(idOf('C'), anyNode().id, 0)).toThrow('INVALID_MOVE')
      expect(snapshot()).toEqual(before)
    })

    it('liga position_locked só no nó movido e lança NODE_NOT_FOUND para id ruim', () => {
      organizer.moveNode(idOf('C'), null, 0)
      expect(db.all('SELECT title FROM nodes WHERE position_locked = 1')).toEqual([{ title: 'C' }])
      expect(() => organizer.moveNode('nope', null, 0)).toThrow('NODE_NOT_FOUND')
    })
  })

  describe('deleteModule', () => {
    it('manda as aulas diretas para o fim de "Sem módulo" e promove as seções na mesma posição', () => {
      organizer.deleteModule(idOf('A'))
      expect(structure().modules.map((m) => [m.title, m.kind])).toEqual([
        ['S', 'module'],
        ['B', 'module'],
        ['C', 'module']
      ])
      expect(titles(mod('S'))).toEqual(['s1', 's2'])
      expect(structure().unassigned.map((l) => l.title)).toEqual(['u1', 'a1', 'a2', 'a3'])
      expect(
        db.get('SELECT 1 FROM nodes WHERE title = ? AND course_id = ?', 'A', id)
      ).toBeUndefined()
      const ords = db
        .all<{ ord: number }>(
          'SELECT ord FROM nodes WHERE parent_id IS NULL AND course_id = ? ORDER BY ord',
          id
        )
        .map((r) => r.ord)
      expect(ords).toEqual([0, 1, 2])
    })

    it('liga position_locked nas seções promovidas e nas aulas deslocadas', () => {
      organizer.deleteModule(idOf('A'))
      expect(
        db.all<{ title: string }>('SELECT title FROM nodes WHERE position_locked = 1')
      ).toEqual([{ title: 'S' }])
      expect(
        db
          .all<{ title: string }>(
            'SELECT title FROM lessons WHERE position_locked = 1 ORDER BY title'
          )
          .map((r) => r.title)
      ).toEqual(['a1', 'a2', 'a3'])
    })

    it('apaga módulo vazio e recusa seção ou id desconhecido', () => {
      organizer.deleteModule(idOf('C'))
      expect(structure().modules.map((m) => m.title)).toEqual(['A', 'B'])
      expect(() => organizer.deleteModule(idOf('S'))).toThrow('INVALID_MOVE')
      expect(() => organizer.deleteModule('nope')).toThrow('NODE_NOT_FOUND')
    })
  })
})
