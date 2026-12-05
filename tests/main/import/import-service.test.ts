import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { LibraryStore } from '../../../src/main/db/library-store'
import { ImportService } from '../../../src/main/import/import-service'
import type { ChatSummary, TelegramGateway } from '../../../src/main/telegram/gateway'
import type { NodeView, RawMessage } from '../../../src/shared/types'
import { CAP_F001, CAP_F058, GUIDE_ASIMOV, textMsg, video } from '../../fixtures/messages'

const chat: ChatSummary = {
  peer: { kind: 'channel', id: '123', accessHash: '456' },
  title: 'Asimov',
  kind: 'channel'
}

const doc: RawMessage = {
  id: 9,
  date: 9,
  text: '#Doc001',
  media: {
    kind: 'document',
    fileName: 'apostila.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 500,
    durationSec: null
  }
}

const history = [textMsg(1, GUIDE_ASIMOV), doc, video(10, CAP_F001), video(11, CAP_F058)]

function fakeGateway(msgs: RawMessage[]): { gateway: TelegramGateway; iterHistory: Mock } {
  const iterHistory = vi.fn(async function* (_: unknown, onProgress: (fetched: number) => void) {
    for (const [i, msg] of msgs.entries()) {
      onProgress(i + 1)
      yield msg
    }
  })
  return { gateway: { iterHistory } as unknown as TelegramGateway, iterHistory }
}

const titles = (nodes: NodeView[]): unknown[] => nodes.map((n) => [n.title, titles(n.children)])

let dir: string
let dbPath: string
let store: LibraryStore

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'import-'))
  dbPath = join(dir, 'library.db')
  store = new LibraryStore(dbPath)
})

afterEach(() => {
  vi.restoreAllMocks()
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

const lastSynced = (courseId: string): unknown => {
  const db = new DatabaseSync(dbPath)
  const row = db.prepare('SELECT last_synced_message_id AS id FROM courses WHERE id = ?')
  const result = row.get(courseId)?.id
  db.close()
  return result
}

const service = (msgs = history): ImportService =>
  new ImportService(fakeGateway(msgs).gateway, store)

describe('analyze', () => {
  it('summarizes the draft, counting only modules that have lessons', async () => {
    const summary = await service().analyze(chat, () => {})
    expect(summary).toEqual({
      draftId: expect.any(String),
      title: 'Asimov',
      strategy: 'guide',
      modules: 2,
      lessons: 2,
      unassigned: 0,
      materials: 1
    })
    expect(store.listCourses()).toEqual([])
  })

  it('counts unassigned lessons among the lessons', async () => {
    const summary = await service([...history, video(12, 'Aula extra')]).analyze(chat, () => {})
    expect(summary).toMatchObject({ modules: 2, lessons: 3, unassigned: 1 })
  })

  it('reports growing progress', async () => {
    const onProgress = vi.fn()
    await service().analyze(chat, onProgress)
    expect(onProgress.mock.calls).toEqual([[1], [2], [3], [4]])
  })

  it('rejects a chat without videos', async () => {
    const promise = service([textMsg(1, GUIDE_ASIMOV), doc]).analyze(chat, () => {})
    await expect(promise).rejects.toThrow(new Error('NO_VIDEOS'))
  })

  it('refuses an imported chat before reading its history', async () => {
    const first = service()
    first.save((await first.analyze(chat, () => {})).draftId)

    const { gateway, iterHistory } = fakeGateway(history)
    const again = new ImportService(gateway, store).analyze(chat, () => {})
    await expect(again).rejects.toThrow(new Error('ALREADY_IMPORTED'))
    expect(iterHistory).not.toHaveBeenCalled()
  })
})

describe('save', () => {
  it('stores the course with the greatest collected message id', async () => {
    const imports = service()
    const courseId = imports.save((await imports.analyze(chat, () => {})).draftId)
    expect(store.listCourses()).toMatchObject([{ id: courseId, title: 'Asimov', total: 2 }])
    expect(lastSynced(courseId)).toBe(11)
  })

  it('counts trailing text messages as collected', async () => {
    const imports = service([...history, textMsg(20, 'aviso')])
    const courseId = imports.save((await imports.analyze(chat, () => {})).draftId)
    expect(lastSynced(courseId)).toBe(20)
  })

  it('drops modules and sections without any lesson in their subtree', async () => {
    const imports = service()
    const courseId = imports.save((await imports.analyze(chat, () => {})).draftId)
    expect(titles(store.getCourseTree(courseId).modules)).toEqual([
      ['Formação Engenheiro de Agentes de IA - Comece por aqui', []],
      [
        'Cursos Adicionais',
        [
          [
            'Como usar LLMs, MCPs e CursorAI',
            [
              [
                'LLMs alternativas - de modelos locais aos principais provedores do mundo',
                [['Utilizando os modelos pagos GPT da OpenAI', []]]
              ]
            ]
          ]
        ]
      ]
    ])
  })

  it('keeps the draft when saving fails, so it can be retried', async () => {
    const imports = service()
    const { draftId } = await imports.analyze(chat, () => {})
    vi.spyOn(store, 'saveImportedCourse').mockImplementationOnce(() => {
      throw new Error('disk full')
    })
    expect(() => imports.save(draftId)).toThrow('disk full')
    const courseId = imports.save(draftId)
    expect(store.listCourses()).toMatchObject([{ id: courseId }])
  })

  it('forgets the draft once saved', async () => {
    const imports = service()
    const { draftId } = await imports.analyze(chat, () => {})
    imports.save(draftId)
    expect(() => imports.save(draftId)).toThrow(new Error('DRAFT_NOT_FOUND'))
  })

  it('refuses a chat imported after the draft was made', async () => {
    const imports = service()
    const first = await imports.analyze(chat, () => {})
    const second = await imports.analyze(chat, () => {})
    imports.save(first.draftId)
    expect(() => imports.save(second.draftId)).toThrow(new Error('ALREADY_IMPORTED'))
    expect(store.listCourses()).toHaveLength(1)
  })
})

describe('discard', () => {
  it('forgets the draft', async () => {
    const imports = service()
    const { draftId } = await imports.analyze(chat, () => {})
    imports.discard(draftId)
    expect(() => imports.save(draftId)).toThrow(new Error('DRAFT_NOT_FOUND'))
    expect(store.listCourses()).toEqual([])
  })
})
