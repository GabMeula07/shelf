import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { CatalogRepository, CoverStore } from '../../../../src/main/modules/catalog'
import { Learning, ProgressRepository } from '../../../../src/main/modules/learning'
import { openDatabase, type Db } from '../../../../src/main/platform/db/database'
import { ImportService } from '../../../../src/main/modules/import/import-service'
import type { TelegramChat, TelegramGateway } from '../../../../src/main/modules/telegram'
import type { RawMessage } from '../../../../src/main/modules/course-structure/types'
import type { ChatSummary, NodeView } from '../../../../src/shared/types'
import { CAP_F001, CAP_F058, GUIDE_EXEMPLO, textMsg, video } from '../../../fixtures/messages'

const chat: TelegramChat = {
  peer: { kind: 'channel', id: '123', accessHash: '456' },
  title: 'Curso Exemplo',
  kind: 'channel'
}

// o que a tela recebe do listChats para o mesmo chat
const listed: ChatSummary = { id: 'channel:123', title: 'Curso Exemplo', kind: 'channel' }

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

const history = [textMsg(1, GUIDE_EXEMPLO), doc, video(10, CAP_F001), video(11, CAP_F058)]

function fakeGateway(msgs: RawMessage[]): { gateway: TelegramGateway; iterHistory: Mock } {
  const iterHistory = vi.fn(async function* (_: unknown, onProgress: (fetched: number) => void) {
    for (const [i, msg] of msgs.entries()) {
      onProgress(i + 1)
      yield msg
    }
  })
  const listChats = async (): Promise<TelegramChat[]> => [chat]
  return { gateway: { iterHistory, listChats } as unknown as TelegramGateway, iterHistory }
}

const titles = (nodes: NodeView[]): unknown[] => nodes.map((n) => [n.title, titles(n.children)])

let dir: string
let dbPath: string
let db: Db
let catalog: CatalogRepository
let learning: Learning

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'import-'))
  dbPath = join(dir, 'library.db')
  db = openDatabase(dbPath)
  catalog = new CatalogRepository(db)
  learning = new Learning(catalog, new ProgressRepository(db))
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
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
  new ImportService(fakeGateway(msgs).gateway, catalog)

describe('analyze', () => {
  it('summarizes the draft, counting only modules that have lessons', async () => {
    const summary = await service().analyze(chat, () => {})
    expect(summary).toEqual({
      draftId: expect.any(String),
      title: 'Curso Exemplo',
      strategy: 'guide',
      modules: 2,
      lessons: 2,
      unassigned: 0,
      extras: [],
      coverDataUrl: null,
      materials: 1
    })
    expect(learning.listCourses()).toEqual([])
  })

  it('counts unassigned lessons among the lessons', async () => {
    const summary = await service([...history, video(5, 'Aula solta')]).analyze(chat, () => {})
    expect(summary).toMatchObject({ modules: 2, lessons: 3, unassigned: 1 })
  })

  it('reports uncoded videos after the last listed lesson as extras, not lessons', async () => {
    const promo = video(20, 'Promo\n= Algo')
    const summary = await service([...history, promo]).analyze(chat, () => {})
    expect(summary.extras).toEqual([{ messageId: 20, title: 'Promo' }])
    expect(summary).toMatchObject({ lessons: 2, unassigned: 0 })
  })

  it('reports growing progress', async () => {
    const onProgress = vi.fn()
    await service().analyze(chat, onProgress)
    expect(onProgress.mock.calls).toEqual([[1], [2], [3], [4]])
  })

  it('rejects a chat without videos', async () => {
    const promise = service([textMsg(1, GUIDE_EXEMPLO), doc]).analyze(chat, () => {})
    await expect(promise).rejects.toThrow(new Error('NO_VIDEOS'))
  })

  it('refuses an imported chat before reading its history', async () => {
    const first = service()
    first.save((await first.analyze(chat, () => {})).draftId)

    const { gateway, iterHistory } = fakeGateway(history)
    const again = new ImportService(gateway, catalog).analyze(chat, () => {})
    await expect(again).rejects.toThrow(new Error('ALREADY_IMPORTED'))
    expect(iterHistory).not.toHaveBeenCalled()
  })
})

describe('foto do chat', () => {
  const photo = Buffer.from('img')
  const withPhoto = (chatPhoto: () => Promise<Buffer | null>): ImportService => {
    const { gateway } = fakeGateway(history)
    return new ImportService(
      { ...gateway, chatPhoto } as unknown as TelegramGateway,
      catalog,
      new CoverStore(join(dir, 'covers'))
    )
  }

  it('brings the photo as a data URL in the summary', async () => {
    const summary = await withPhoto(async () => photo).analyze(chat, () => {})
    expect(summary.coverDataUrl).toBe(`data:image/jpeg;base64,${photo.toString('base64')}`)
  })

  it('stores the photo with the course', async () => {
    const imports = withPhoto(async () => photo)
    const id = imports.save((await imports.analyze(chat, () => {})).draftId)
    expect(existsSync(join(dir, 'covers', `${id}.jpg`))).toBe(true)
    expect(catalog.listCourses()[0].coverPath).toBe(join(dir, 'covers', `${id}.jpg`))
  })

  it('has no cover when the chat has no photo', async () => {
    const imports = withPhoto(async () => null)
    const summary = await imports.analyze(chat, () => {})
    expect(summary.coverDataUrl).toBeNull()
    const id = imports.save(summary.draftId)
    expect(existsSync(join(dir, 'covers', `${id}.jpg`))).toBe(false)
  })

  it('does not fail the analysis when the photo fails', async () => {
    const imports = withPhoto(async () => {
      throw new Error('boom')
    })
    await expect(imports.analyze(chat, () => {})).resolves.toMatchObject({ coverDataUrl: null })
  })
})

describe('chatPhoto (seletor)', () => {
  const setup = (): { imports: ImportService; chatPhoto: Mock } => {
    const chatPhoto = vi.fn(async () => Buffer.from('img'))
    const { gateway } = fakeGateway(history)
    const imports = new ImportService(
      { ...gateway, chatPhoto } as unknown as TelegramGateway,
      catalog
    )
    return { imports, chatPhoto }
  }

  it('gives a listed chat photo as a data URL, once', async () => {
    const { imports, chatPhoto } = setup()
    await imports.listChats()
    const url = `data:image/jpeg;base64,${Buffer.from('img').toString('base64')}`
    await expect(imports.chatPhoto(listed.id)).resolves.toBe(url)
    await expect(imports.chatPhoto(listed.id)).resolves.toBe(url)
    expect(chatPhoto).toHaveBeenCalledTimes(1)
  })

  it('is null for an unknown chat', async () => {
    await expect(setup().imports.chatPhoto('channel:999')).resolves.toBeNull()
  })

  it('is null when the chat has no photo', async () => {
    const { imports, chatPhoto } = setup()
    chatPhoto.mockResolvedValue(null as never)
    await imports.listChats()
    await expect(imports.chatPhoto(listed.id)).resolves.toBeNull()
  })
})

describe('save with extras', () => {
  const withPromo = [...history, video(20, 'Promo\n= Algo')]

  it('leaves the extras out by default', async () => {
    const imports = service(withPromo)
    const id = imports.save((await imports.analyze(chat, () => {})).draftId)
    expect(learning.getCourseTree(id).total).toBe(2)
  })

  it('includes the extras as lessons without a module when asked', async () => {
    const imports = service(withPromo)
    const id = imports.save((await imports.analyze(chat, () => {})).draftId, {
      includeExtras: true
    })
    const tree = learning.getCourseTree(id)
    expect(tree.total).toBe(3)
    expect(tree.unassigned.map((l) => l.title)).toEqual(['Promo'])
  })
})

describe('save', () => {
  it('stores the course with the greatest collected message id', async () => {
    const imports = service()
    const courseId = imports.save((await imports.analyze(chat, () => {})).draftId)
    expect(learning.listCourses()).toMatchObject([
      { id: courseId, title: 'Curso Exemplo', total: 2 }
    ])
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
    expect(titles(learning.getCourseTree(courseId).modules)).toEqual([
      ['Introdução à Programação - Comece por aqui', []],
      [
        'Cursos Adicionais',
        [
          [
            'Como usar bibliotecas e ferramentas',
            [
              [
                'Bibliotecas alternativas - das mais simples às mais usadas',
                [['Utilizando as bibliotecas pagas', []]]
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
    vi.spyOn(catalog, 'saveImportedCourse').mockImplementationOnce(() => {
      throw new Error('disk full')
    })
    expect(() => imports.save(draftId)).toThrow('disk full')
    const courseId = imports.save(draftId)
    expect(learning.listCourses()).toMatchObject([{ id: courseId }])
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
    expect(learning.listCourses()).toHaveLength(1)
  })
})

describe('cancel', () => {
  it('forgets the current draft', async () => {
    const imports = service()
    await imports.listChats()
    const { draftId } = await imports.analyzeLatest(listed, listeners())
    imports.cancel()
    expect(() => imports.save(draftId)).toThrow(new Error('DRAFT_NOT_FOUND'))
    expect(learning.listCourses()).toEqual([])
  })
})

describe('cancelling an analysis', () => {
  // histórico controlado: dá para abortar entre uma mensagem e outra
  function slowGateway(onRead: (index: number) => void): {
    gateway: TelegramGateway
    read: number[]
    closed: () => boolean
    iterHistory: Mock
  } {
    const read: number[] = []
    let closed = false
    const iterHistory = vi.fn(async function* () {
      try {
        for (const [i, msg] of history.entries()) {
          read.push(i)
          onRead(i)
          yield msg
        }
      } finally {
        closed = true
      }
    })
    const gateway = { iterHistory } as unknown as TelegramGateway
    return { gateway, read, closed: () => closed, iterHistory }
  }

  it('stops reading at the next message, keeps no draft and rejects with CANCELLED', async () => {
    const controller = new AbortController()
    const fake = slowGateway((i) => i === 1 && controller.abort())
    const imports = new ImportService(fake.gateway, catalog)
    const drafts = (imports as unknown as { drafts: Map<string, unknown> }).drafts
    await expect(imports.analyze(chat, () => {}, controller.signal)).rejects.toThrow(/^CANCELLED$/)
    expect(fake.read).toEqual([0, 1])
    expect(fake.closed()).toBe(true)
    expect(drafts.size).toBe(0)
  })

  it('does not start reading when already cancelled', async () => {
    const fake = slowGateway(() => {})
    const imports = new ImportService(fake.gateway, catalog)
    await expect(imports.analyze(chat, () => {}, AbortSignal.abort())).rejects.toThrow('CANCELLED')
    expect(fake.iterHistory).not.toHaveBeenCalled()
  })

  it('keeps no draft when cancelled as the history ends', async () => {
    const controller = new AbortController()
    const gateway = {
      iterHistory: async function* () {
        yield* history
        controller.abort()
      }
    } as unknown as TelegramGateway
    const imports = new ImportService(gateway, catalog)
    await expect(imports.analyze(chat, () => {}, controller.signal)).rejects.toThrow('CANCELLED')
  })

  it('hands the flood wait callback to the history read', async () => {
    const fake = slowGateway(() => {})
    const onFloodWait = vi.fn()
    const onProgress = (): void => {}
    const imports = new ImportService(fake.gateway, catalog)
    await imports.analyze(chat, onProgress, undefined, onFloodWait)
    expect(fake.iterHistory).toHaveBeenCalledWith(chat.peer, onProgress, onFloodWait)
  })
})

// A primeira leitura entrega uma mensagem e para até o teste liberar; as seguintes
// entregam o histórico inteiro.
function gatedGateway(): { gateway: TelegramGateway; release: () => void; iterHistory: Mock } {
  let release = (): void => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  const iterHistory = vi.fn(async function* (
    _: unknown,
    onProgress: (fetched: number) => void,
    onFloodWait?: (seconds: number) => void
  ) {
    calls += 1
    if (calls === 1) {
      yield history[0]
      onProgress(1)
      await gate
      onProgress(2)
      onFloodWait?.(5)
    }
    yield* history
  })
  const listChats = async (): Promise<TelegramChat[]> => [chat]
  return {
    gateway: { iterHistory, listChats } as unknown as TelegramGateway,
    release,
    iterHistory
  }
}

const listeners = (): { onProgress: Mock; onFloodWait: Mock } => ({
  onProgress: vi.fn(),
  onFloodWait: vi.fn()
})

describe('only the latest analysis counts', () => {
  it('a new analysis cancels the previous one and silences it', async () => {
    const fake = gatedGateway()
    const imports = new ImportService(fake.gateway, catalog)
    await imports.listChats()
    const first = listeners()
    const running = imports.analyzeLatest(listed, first)
    const settled = expect(running).rejects.toThrow(/^CANCELLED$/)
    await vi.waitFor(() => expect(first.onProgress).toHaveBeenCalledWith(1))

    const second = imports.analyzeLatest(listed, listeners())
    fake.release()
    await settled
    await expect(second).resolves.toMatchObject({ draftId: expect.any(String) })
    expect(first.onProgress).toHaveBeenCalledTimes(1)
    expect(first.onFloodWait).not.toHaveBeenCalled()
  })

  it('cancel rejects the running analysis with CANCELLED', async () => {
    const fake = gatedGateway()
    const imports = new ImportService(fake.gateway, catalog)
    await imports.listChats()
    const first = listeners()
    const running = imports.analyzeLatest(listed, first)
    const settled = expect(running).rejects.toThrow(/^CANCELLED$/)
    await vi.waitFor(() => expect(first.onProgress).toHaveBeenCalledWith(1))
    imports.cancel()
    fake.release()
    await settled
  })

  it('cancel with nothing running does nothing', async () => {
    const imports = service()
    await imports.listChats()
    expect(() => imports.cancel()).not.toThrow()
    await expect(imports.analyzeLatest(listed, listeners())).resolves.toMatchObject({
      draftId: expect.any(String)
    })
  })

  it('hands wrapped listeners to the history read', async () => {
    const fake = gatedGateway()
    const imports = new ImportService(fake.gateway, catalog)
    await imports.listChats()
    const own = listeners()
    const running = imports.analyzeLatest(listed, own)
    fake.release()
    await running
    expect(own.onProgress).toHaveBeenCalledWith(2)
    expect(own.onFloodWait).toHaveBeenCalledWith(5)
  })
})

describe('one draft at a time', () => {
  it('cancel after the analysis resolved discards its draft', async () => {
    const imports = service()
    await imports.listChats()
    const { draftId } = await imports.analyzeLatest(listed, listeners())
    imports.cancel()
    expect(() => imports.save(draftId)).toThrow(new Error('DRAFT_NOT_FOUND'))
  })

  it('a new analysis discards the previous draft', async () => {
    const imports = service()
    await imports.listChats()
    const first = await imports.analyzeLatest(listed, listeners())
    const second = await imports.analyzeLatest(listed, listeners())
    expect(() => imports.save(first.draftId)).toThrow(new Error('DRAFT_NOT_FOUND'))
    expect(imports.save(second.draftId)).toEqual(expect.any(String))
  })

  it('cancel with nothing in flight does nothing', () => {
    expect(() => service().cancel()).not.toThrow()
  })

  it('cancel after save leaves the saved course alone', async () => {
    const imports = service()
    await imports.listChats()
    const { draftId } = await imports.analyzeLatest(listed, listeners())
    const courseId = imports.save(draftId)
    imports.cancel()
    expect(catalog.listCourses().map((course) => course.id)).toEqual([courseId])
  })
})

describe('chats', () => {
  it('lists chats with an opaque id and no Telegram identity', async () => {
    const chats = await service().listChats()
    expect(chats).toEqual([listed])
    expect(JSON.stringify(chats)).not.toContain('accessHash')
  })

  it('analyzes a listed chat by its id', async () => {
    const imports = service()
    await imports.listChats()
    await expect(imports.analyzeLatest(listed, listeners())).resolves.toMatchObject({
      title: 'Curso Exemplo'
    })
  })

  it('rejects an unlisted chat without reading history', async () => {
    const fake = fakeGateway(history)
    const imports = new ImportService(fake.gateway, catalog)
    await expect(imports.analyzeLatest(listed, listeners())).rejects.toThrow('CHAT_NOT_FOUND')
    expect(fake.iterHistory).not.toHaveBeenCalled()
  })
})
