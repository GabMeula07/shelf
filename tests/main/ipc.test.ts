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
  catalog: { getLesson: ReturnType<typeof vi.fn> }
  learning: Record<string, ReturnType<typeof vi.fn>>
  cache: Record<string, ReturnType<typeof vi.fn>>
  server: { urlFor: ReturnType<typeof vi.fn> }
  connection: {
    status: ReturnType<typeof vi.fn>
    setCredentials: ReturnType<typeof vi.fn>
    gateway: object
  }
  imports: Record<string, ReturnType<typeof vi.fn>>
  exports: { export: ReturnType<typeof vi.fn> }
}

beforeEach(() => {
  handlers.clear()
  openPath.mockReset()
  sender.isDestroyed.mockReturnValue(false)
  sender.send.mockReset()
  services = {
    catalog: { getLesson: vi.fn(() => ({ title: 'Aula' })) },
    learning: {
      listCourses: vi.fn(),
      getCourseTree: vi.fn(),
      getLessonPlayback: vi.fn(() => playback),
      saveProgress: vi.fn(),
      setCompleted: vi.fn(),
      setCourseSpeed: vi.fn()
    },
    cache: { setActive: vi.fn(), enforceLimit: vi.fn() },
    server: { urlFor: vi.fn(() => 'http://u') },
    connection: {
      status: vi.fn(),
      setCredentials: vi.fn(),
      gateway: { openMedia: vi.fn(), sendCode: vi.fn(), signIn: vi.fn(), checkPassword: vi.fn() }
    },
    imports: {
      analyzeLatest: vi.fn(async () => ({ draftId: 'd' })),
      cancelAnalysis: vi.fn(),
      save: vi.fn(),
      discard: vi.fn()
    },
    exports: { export: vi.fn(async () => '/tmp/aula.mp4') }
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
      'import:analyze',
      'import:cancelAnalyze',
      'import:discard',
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
    expect(services.cache.setActive).not.toHaveBeenCalled()
  })

  it('player:open joins the playback and the URL', async () => {
    await expect(invoke('player:open', 'l1')).resolves.toEqual({ ...playback, url: 'http://u' })
  })

  it('player:setSpeed refuses invalid speeds', async () => {
    for (const speed of [NaN, 0, -1, Infinity]) {
      await expect(invoke('player:setSpeed', 'c1', speed)).rejects.toThrow(/^INVALID_SPEED$/)
    }
    expect(services.learning.setCourseSpeed).not.toHaveBeenCalled()
  })

  it('player:openExternally fails when the system cannot open the file', async () => {
    openPath.mockResolvedValue('no app')
    await expect(invoke('player:openExternally', 'l1')).rejects.toThrow(/^OPEN_FAILED$/)
  })

  it('errors without a code cross as UNKNOWN', async () => {
    services.imports.save.mockImplementation(() => {
      throw new Error('disk full')
    })
    await expect(invoke('import:save', 'd')).rejects.toThrow(/^UNKNOWN$/)
  })

  it('import:analyze sends progress to the sender while it is alive', async () => {
    services.imports.analyzeLatest.mockImplementation(
      async (_chat, listeners: { onProgress: (n: number) => void }) => {
        listeners.onProgress(3)
        return { draftId: 'd' }
      }
    )
    await invoke('import:analyze', { peer: {}, title: 't', kind: 'channel' })
    expect(sender.send).toHaveBeenCalledWith('import:progress', 3)

    sender.send.mockReset()
    sender.isDestroyed.mockReturnValue(true)
    await invoke('import:analyze', { peer: {}, title: 't', kind: 'channel' })
    expect(sender.send).not.toHaveBeenCalled()
  })

  it('import:cancelAnalyze cancels the running analysis', async () => {
    await invoke('import:cancelAnalyze')
    expect(services.imports.cancelAnalysis).toHaveBeenCalledOnce()
  })
})
