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
  playback: { open: ReturnType<typeof vi.fn>; exportLesson: ReturnType<typeof vi.fn> }
  identity: Record<string, ReturnType<typeof vi.fn>>
  imports: Record<string, ReturnType<typeof vi.fn>>
  coverBackfill: { run: ReturnType<typeof vi.fn> }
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
      exportLesson: vi.fn(async () => '/tmp/aula.mp4')
    },
    identity: {
      status: vi.fn(),
      setCredentials: vi.fn(),
      sendCode: vi.fn(),
      signIn: vi.fn(async () => 'ok'),
      checkPassword: vi.fn()
    },
    imports: {
      listChats: vi.fn(async () => []),
      analyzeLatest: vi.fn(async () => ({ draftId: 'd' })),
      cancel: vi.fn(),
      save: vi.fn()
    },
    coverBackfill: { run: vi.fn(async () => 0) }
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
      'auth:status',
      'chats:list',
      'chats:photo',
      'import:analyze',
      'import:cancel',
      'import:save',
      'library:course',
      'library:list',
      'player:open',
      'player:openExternally',
      'player:saveProgress',
      'player:setCompleted',
      'player:setSpeed'
    ])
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
