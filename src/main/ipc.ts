import { ipcMain, shell } from 'electron'
import type { AppApi } from '../shared/api'
import { ipcErrorCode } from './ipc-errors'
import type { ImportService } from './import/import-service'
import { LatestOnly, whileCurrent } from './import/latest-only'
import type { BlockCache } from './media/block-cache'
import { lessonResolver, type LessonExports } from './media/lesson-media'
import type { MediaServer } from './media/media-server'
import type { CatalogRepository } from './modules/catalog'
import type { Learning } from './modules/learning'
import type { TelegramConnection } from './modules/telegram'

type Services = {
  catalog: CatalogRepository
  learning: Learning
  cache: BlockCache
  server: MediaServer
  connection: TelegramConnection
  imports: ImportService
  exports: LessonExports
}

function handle<A extends unknown[]>(
  channel: string,
  fn: (...args: A) => unknown,
  withSender?: false
): void
function handle<A extends unknown[]>(
  channel: string,
  fn: (sender: Electron.WebContents, ...args: A) => unknown,
  withSender: true
): void
function handle(channel: string, fn: (...args: never[]) => unknown, withSender = false): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await fn(...((withSender ? [event.sender, ...args] : args) as never[]))
    } catch (error) {
      // o Electron registra a rejeição no console: só o código pode passar
      // sem `cause`: o original poderia levar dados pessoais para o log
      // eslint-disable-next-line preserve-caught-error
      throw new Error(ipcErrorCode(error))
    }
  })
}

type Args<F> = F extends (...args: infer A) => unknown ? A : never

export function registerIpc(services: Services): void {
  const { catalog, learning, cache, server, connection, imports, exports } = services
  const gw = connection.gateway
  const resolve = lessonResolver(catalog, gw)

  handle('auth:status', () => connection.status())
  handle('auth:setCredentials', (...[id, hash]: Args<AppApi['auth']['setCredentials']>) =>
    connection.setCredentials(id, hash)
  )
  handle('auth:sendCode', (phone: string) => gw.sendCode(phone))
  handle('auth:signIn', (code: string) => gw.signIn(code))
  handle('auth:checkPassword', (password: string) => gw.checkPassword(password))

  handle('chats:list', () => gw.listChats())

  const analyses = new LatestOnly()
  handle(
    'import:analyze',
    (sender, ...[chat]: Args<AppApi['import']['analyze']>) => {
      const signal = analyses.next()
      const emit = (channel: string): ((value: number) => void) =>
        whileCurrent(signal, (value: number) => {
          if (!sender.isDestroyed()) sender.send(channel, value)
        })
      return imports.analyze(chat, emit('import:progress'), signal, emit('import:floodWait'))
    },
    true
  )
  handle('import:cancelAnalyze', () => analyses.cancel())
  handle('import:save', (draftId: string) => imports.save(draftId))
  handle('import:discard', (draftId: string) => imports.discard(draftId))

  handle('library:list', () => learning.listCourses())
  handle('library:course', (id: string) => learning.getCourseTree(id))

  handle('player:open', (lessonId: string) => {
    // primeiro o banco: um id desconhecido não chega ao cache nem à URL
    const playback = learning.getLessonPlayback(lessonId)
    cache.setActive(lessonId)
    cache.enforceLimit()
    return { ...playback, url: server.urlFor(lessonId) }
  })
  handle('player:saveProgress', (...[id, pos, dur]: Args<AppApi['player']['saveProgress']>) =>
    learning.saveProgress(id, pos, dur)
  )
  handle('player:setCompleted', (...[id, done]: Args<AppApi['player']['setCompleted']>) =>
    learning.setCompleted(id, done)
  )
  handle('player:setSpeed', (...[courseId, speed]: Args<AppApi['player']['setSpeed']>) => {
    if (!Number.isFinite(speed) || speed <= 0) throw new Error('INVALID_SPEED')
    learning.setCourseSpeed(courseId, speed)
  })
  handle('player:openExternally', async (lessonId: string) => {
    const { title } = catalog.getLesson(lessonId)
    const src = await resolve(lessonId)
    const path = await exports.export(cache, lessonId, src, title)
    // openPath não rejeita: devolve a mensagem de erro
    if (await shell.openPath(path)) throw new Error('OPEN_FAILED')
  })
}
