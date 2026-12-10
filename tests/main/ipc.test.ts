import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerIpc } from '../../src/main/ipc'

type Handler = (event: unknown, ...args: unknown[]) => unknown

const { handlers, openPath } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  openPath: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: Handler) => handlers.set(channel, fn) },
  shell: { openPath },
  // o ipc.ts chega a modules/telegram (via ipc-errors), e secrets.ts importa estes dois
  app: { getPath: () => '/tmp/nao-usado' },
  safeStorage: {}
}))

const sender = { isDestroyed: vi.fn(() => false), send: vi.fn() }

function invoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const handler = handlers.get(channel)
  if (!handler) throw new Error(`canal não registrado: ${channel}`)
  return Promise.resolve(handler({ sender }, ...args))
}

const playback = { lessonId: 'l1', title: 'Aula' }

let services: {
  learning: Record<string, ReturnType<typeof vi.fn>>
  playback: Record<string, ReturnType<typeof vi.fn>>
  identity: Record<string, ReturnType<typeof vi.fn>>
  imports: Record<string, ReturnType<typeof vi.fn>>
  coverBackfill: { run: ReturnType<typeof vi.fn> }
  organizer: Record<string, ReturnType<typeof vi.fn>>
  materials: Record<string, ReturnType<typeof vi.fn>>
}

beforeEach(() => {
  handlers.clear()
  openPath.mockReset()
  sender.isDestroyed.mockReturnValue(false)
  sender.send.mockReset()
  services = {
    learning: {
      listCourses: vi.fn(),
      getCourseTree: vi.fn(),
      getLessonPlayback: vi.fn(() => playback),
      saveProgress: vi.fn(),
      setCompleted: vi.fn(),
      setCourseSpeed: vi.fn()
    },
    playback: {
      open: vi.fn(() => 'http://u'),
      exportLesson: vi.fn(async () => '/tmp/aula.mp4'),
      cacheUsage: vi.fn(() => ({ usedBytes: 1, limitBytes: 2 })),
      setCacheLimit: vi.fn(),
      listOffline: vi.fn(() => []),
      makeOffline: vi.fn(),
      releaseOffline: vi.fn()
    },
    identity: {
      status: vi.fn(),
      setCredentials: vi.fn(),
      sendCode: vi.fn(),
      signIn: vi.fn(async () => 'ok'),
      checkPassword: vi.fn(),
      signOut: vi.fn()
    },
    imports: {
      listChats: vi.fn(async () => []),
      analyzeLatest: vi.fn(async () => ({ draftId: 'd' })),
      cancel: vi.fn(),
      save: vi.fn()
    },
    coverBackfill: { run: vi.fn(async () => 0) },
    organizer: {
      renameCourse: vi.fn(),
      renameNode: vi.fn(),
      renameLesson: vi.fn(),
      createModule: vi.fn(() => 'novo'),
      moveNode: vi.fn(),
      moveLesson: vi.fn(),
      deleteModule: vi.fn()
    },
    materials: {
      list: vi.fn(() => ({ packages: [], files: [] })),
      download: vi.fn(),
      forLesson: vi.fn(() => []),
      link: vi.fn(),
      resolve: vi.fn((id: string, what: string) => `/dados/${id}/${what}`)
    }
  }
  registerIpc(services as unknown as Parameters<typeof registerIpc>[0])
})

describe('IPC', () => {
  it('registers exactly the channels of the AppApi', () => {
    expect([...handlers.keys()].sort()).toEqual([
      'auth:checkPassword',
      'auth:sendCode',
      'auth:setCredentials',
      'auth:signIn',
      'auth:signOut',
      'auth:status',
      'cache:setLimit',
      'cache:usage',
      'chats:list',
      'chats:photo',
      'import:analyze',
      'import:cancel',
      'import:save',
      'library:course',
      'library:list',
      'materials:download',
      'materials:forLesson',
      'materials:link',
      'materials:list',
      'materials:open',
      'materials:openFolder',
      'offline:list',
      'offline:make',
      'offline:release',
      'organize:createModule',
      'organize:deleteModule',
      'organize:moveLesson',
      'organize:moveNode',
      'organize:renameCourse',
      'organize:renameLesson',
      'organize:renameNode',
      'player:open',
      'player:openExternally',
      'player:saveProgress',
      'player:setCompleted',
      'player:setSpeed'
    ])
  })

  it('organize:* calls the organizer with the arguments in order', async () => {
    await invoke('organize:renameCourse', 'c1', 'Curso')
    await invoke('organize:renameNode', 'n1', 'Novo')
    await invoke('organize:renameLesson', 'l1', 'Aula')
    await expect(invoke('organize:createModule', 'c1', 'Módulo')).resolves.toBe('novo')
    await invoke('organize:moveNode', 'n1', null, 2)
    await invoke('organize:moveLesson', 'l1', 'n2', 0)
    await invoke('organize:deleteModule', 'n1')
    const o = services.organizer
    expect(o.renameCourse).toHaveBeenCalledWith('c1', 'Curso')
    expect(o.renameNode).toHaveBeenCalledWith('n1', 'Novo')
    expect(o.renameLesson).toHaveBeenCalledWith('l1', 'Aula')
    expect(o.createModule).toHaveBeenCalledWith('c1', 'Módulo')
    expect(o.moveNode).toHaveBeenCalledWith('n1', null, 2)
    expect(o.moveLesson).toHaveBeenCalledWith('l1', 'n2', 0)
    expect(o.deleteModule).toHaveBeenCalledWith('n1')
  })

  it('organize:renameCourse lets INVALID_TITLE cross the IPC', async () => {
    services.organizer.renameCourse.mockImplementationOnce(() => {
      throw new Error('INVALID_TITLE')
    })
    await expect(invoke('organize:renameCourse', 'c1', '   ')).rejects.toThrow(/^INVALID_TITLE$/)
  })

  it('cache:* and offline:* call the playback with the arguments in order', async () => {
    await expect(invoke('cache:usage')).resolves.toEqual({ usedBytes: 1, limitBytes: 2 })
    await invoke('cache:setLimit', 2147483648)
    await expect(invoke('offline:list')).resolves.toEqual([])
    await invoke('offline:make', 'n1')
    await invoke('offline:release', 'n1')
    const p = services.playback
    expect(p.setCacheLimit).toHaveBeenCalledWith(2147483648)
    expect(p.makeOffline).toHaveBeenCalledWith('n1')
    expect(p.releaseOffline).toHaveBeenCalledWith('n1')
  })

  it('cache:setLimit lets INVALID_CACHE_LIMIT cross the IPC', async () => {
    services.playback.setCacheLimit.mockImplementation(() => {
      throw new Error('INVALID_CACHE_LIMIT')
    })
    await expect(invoke('cache:setLimit', 5)).rejects.toThrow(/^INVALID_CACHE_LIMIT$/)
  })

  it('materials:* calls the service with the arguments in order', async () => {
    await expect(invoke('materials:list', 'c1')).resolves.toEqual({ packages: [], files: [] })
    await invoke('materials:download', 'c1', 'p1')
    await expect(invoke('materials:forLesson', 'l1')).resolves.toEqual([])
    await invoke('materials:link', 'f1', 'node', 'n1')
    const m = services.materials
    expect(m.list).toHaveBeenCalledWith('c1')
    expect(m.download).toHaveBeenCalledWith('c1', 'p1')
    expect(m.forLesson).toHaveBeenCalledWith('l1')
    expect(m.link).toHaveBeenCalledWith('f1', { kind: 'node', id: 'n1' })
  })

  it('materials:open and openFolder open the resolved path with the system', async () => {
    openPath.mockResolvedValue('')
    await invoke('materials:open', 'f1')
    await invoke('materials:openFolder', 'f1')
    expect(openPath).toHaveBeenNthCalledWith(1, '/dados/f1/file')
    expect(openPath).toHaveBeenNthCalledWith(2, '/dados/f1/folder')
  })

  it('materials:open rejects with OPEN_FAILED when the system cannot open it', async () => {
    openPath.mockResolvedValue('não abriu')
    await expect(invoke('materials:open', 'f1')).rejects.toThrow(/^OPEN_FAILED$/)
  })

  it('materials:open lets MATERIAL_NOT_FOUND cross the IPC', async () => {
    services.materials.resolve.mockImplementation(() => {
      throw new Error('MATERIAL_NOT_FOUND')
    })
    await expect(invoke('materials:open', 'x')).rejects.toThrow(/^MATERIAL_NOT_FOUND$/)
    expect(openPath).not.toHaveBeenCalled()
  })

  it('auth:signOut calls the identity', async () => {
    await invoke('auth:signOut')
    expect(services.identity.signOut).toHaveBeenCalledOnce()
  })

  it('organize:moveNode lets the published code cross the IPC', async () => {
    services.organizer.moveNode.mockImplementation(() => {
      throw new Error('INVALID_MOVE')
    })
    await expect(invoke('organize:moveNode', 'n1', 'n2', 0)).rejects.toThrow(/^INVALID_MOVE$/)
  })

  it('player:open rejects an unknown lesson before touching the cache', async () => {
    services.learning.getLessonPlayback.mockImplementation(() => {
      throw new Error('lesson not found: x')
    })
    await expect(invoke('player:open', 'x')).rejects.toThrow(/^LESSON_NOT_FOUND$/)
    expect(services.playback.open).not.toHaveBeenCalled()
  })

  it('player:open joins the playback and the URL', async () => {
    await expect(invoke('player:open', 'l1')).resolves.toEqual({ ...playback, url: 'http://u' })
  })

  it('player:setSpeed passes the learning rejection through', async () => {
    // a regra é do learning; aqui só se garante que o código atravessa o IPC
    services.learning.setCourseSpeed.mockImplementation(() => {
      throw new Error('INVALID_SPEED')
    })
    // INVALID_SPEED não é publicado: a tela mostra o texto genérico, como antes
    await expect(invoke('player:setSpeed', 'c1', NaN)).rejects.toThrow(/^UNKNOWN$/)
    expect(services.learning.setCourseSpeed).toHaveBeenCalledWith('c1', NaN)
  })

  it('player:openExternally fails when the system cannot open the file', async () => {
    openPath.mockResolvedValue('no app')
    await expect(invoke('player:openExternally', 'l1')).rejects.toThrow(/^OPEN_FAILED$/)
  })

  it('player:openExternally opens the exported copy of that lesson', async () => {
    openPath.mockResolvedValue('')
    await invoke('player:openExternally', 'l1')
    expect(services.playback.exportLesson).toHaveBeenCalledWith('l1')
    expect(openPath).toHaveBeenCalledWith('/tmp/aula.mp4')
  })

  it('errors without a code cross as UNKNOWN', async () => {
    services.imports.save.mockImplementation(() => {
      throw new Error('disk full')
    })
    await expect(invoke('import:save', 'd')).rejects.toThrow(/^UNKNOWN$/)
  })

  it('import:analyze sends progress to the sender while it is alive', async () => {
    services.imports.analyzeLatest.mockImplementation(
      async (
        _chat,
        listeners: { onProgress: (n: number) => void; onFloodWait: (s: number) => void }
      ) => {
        listeners.onProgress(3)
        listeners.onFloodWait(5)
        return { draftId: 'd' }
      }
    )
    await invoke('import:analyze', { peer: {}, title: 't', kind: 'channel' })
    expect(sender.send).toHaveBeenCalledWith('import:progress', 3)
    expect(sender.send).toHaveBeenCalledWith('import:floodWait', 5)

    sender.send.mockReset()
    sender.isDestroyed.mockReturnValue(true)
    await invoke('import:analyze', { peer: {}, title: 't', kind: 'channel' })
    expect(sender.send).not.toHaveBeenCalled()
  })

  it('import:cancel cancels the import session', async () => {
    await invoke('import:cancel')
    expect(services.imports.cancel).toHaveBeenCalledOnce()
  })

  it('auth:signIn routes to identity', async () => {
    services.identity.signIn.mockResolvedValue('needs-password')
    await expect(invoke('auth:signIn', '123')).resolves.toBe('needs-password')
    expect(services.identity.signIn).toHaveBeenCalledWith('123')
  })

  it('chats:list routes to the import session', async () => {
    services.imports.listChats.mockResolvedValue([{ id: 'channel:1', title: 't', kind: 'channel' }])
    await expect(invoke('chats:list')).resolves.toEqual([
      { id: 'channel:1', title: 't', kind: 'channel' }
    ])
  })

  it('starts the cover backfill when the library is listed, without waiting or failing on it', async () => {
    services.coverBackfill.run.mockRejectedValue(new Error('boom'))
    services.learning.listCourses.mockReturnValue([])
    await expect(handlers.get('library:list')?.({ sender })).resolves.toEqual([])
    expect(services.coverBackfill.run).toHaveBeenCalledOnce()
  })
})
