import { ipcMain, shell } from 'electron'
import type { AppApi } from '../shared/api'
import { ipcErrorCode } from './ipc-errors'
import type { CourseOrganizer } from './modules/catalog'
import type { Identity } from './modules/identity'
import type { CoverBackfill, ImportService } from './modules/import'
import type { Materials } from './modules/materials'
import type { Playback } from './modules/playback'
import type { Learning } from './modules/learning'

type Services = {
  identity: Identity
  learning: Learning
  playback: Playback
  imports: ImportService
  coverBackfill: CoverBackfill
  organizer: CourseOrganizer
  materials: Materials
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

/** Envia ao renderer que pediu, enquanto ele existir. */
const toSender =
  (sender: Electron.WebContents, channel: string) =>
  (value: number): void => {
    if (!sender.isDestroyed()) sender.send(channel, value)
  }

export function registerIpc(services: Services): void {
  const { identity, learning, playback, imports, coverBackfill, organizer, materials } = services

  handle('auth:status', () => identity.status())
  handle('auth:setCredentials', (...[id, hash]: Args<AppApi['auth']['setCredentials']>) =>
    identity.setCredentials(id, hash)
  )
  handle('auth:sendCode', (phone: string) => identity.sendCode(phone))
  handle('auth:signIn', (code: string) => identity.signIn(code))
  handle('auth:checkPassword', (password: string) => identity.checkPassword(password))

  handle('auth:signOut', () => identity.signOut())

  handle('chats:list', () => imports.listChats())
  handle('chats:photo', (id: string) => imports.chatPhoto(id))

  handle(
    'import:analyze',
    (sender, ...[chat]: Args<AppApi['import']['analyze']>) =>
      imports.analyzeLatest(chat, {
        onProgress: toSender(sender, 'import:progress'),
        onFloodWait: toSender(sender, 'import:floodWait')
      }),
    true
  )
  handle('import:cancel', () => imports.cancel())
  handle('import:save', (...[draftId, options]: Args<AppApi['import']['save']>) =>
    imports.save(draftId, options)
  )

  handle('library:list', () => {
    // fotos dos cursos antigos, em segundo plano: a lista não espera nem falha por isso
    coverBackfill.run().catch(() => undefined)
    return learning.listCourses()
  })
  handle('library:course', (id: string) => learning.getCourseTree(id))

  handle('organize:renameCourse', (...[id, title]: Args<AppApi['organize']['renameCourse']>) =>
    organizer.renameCourse(id, title)
  )
  handle('organize:renameNode', (...[id, title]: Args<AppApi['organize']['renameNode']>) =>
    organizer.renameNode(id, title)
  )
  handle('organize:renameLesson', (...[id, title]: Args<AppApi['organize']['renameLesson']>) =>
    organizer.renameLesson(id, title)
  )
  handle('organize:createModule', (...[id, title]: Args<AppApi['organize']['createModule']>) =>
    organizer.createModule(id, title)
  )
  handle('organize:moveNode', (...[id, parent, at]: Args<AppApi['organize']['moveNode']>) =>
    organizer.moveNode(id, parent, at)
  )
  handle('organize:moveLesson', (...[id, node, at]: Args<AppApi['organize']['moveLesson']>) =>
    organizer.moveLesson(id, node, at)
  )
  handle('organize:deleteModule', (id: string) => organizer.deleteModule(id))

  handle('cache:usage', () => playback.cacheUsage())
  handle('cache:setLimit', (bytes: number) => playback.setCacheLimit(bytes))
  handle('offline:list', () => playback.listOffline())
  handle('offline:make', (nodeId: string) => playback.makeOffline(nodeId))
  handle('offline:release', (nodeId: string) => playback.releaseOffline(nodeId))

  handle('materials:list', (courseId: string) => materials.list(courseId))
  handle('materials:download', (...[courseId, packageId]: Args<AppApi['materials']['download']>) =>
    materials.download(courseId, packageId)
  )
  handle('materials:forLesson', (lessonId: string) => materials.forLesson(lessonId))
  handle('materials:link', (...[fileId, kind, id]: Args<AppApi['materials']['link']>) =>
    materials.link(fileId, { kind, id })
  )
  handle('materials:open', async (fileId: string) => {
    // openPath não rejeita: devolve a mensagem de erro
    if (await shell.openPath(materials.resolve(fileId, 'file'))) throw new Error('OPEN_FAILED')
  })
  handle('materials:openFolder', async (fileId: string) => {
    if (await shell.openPath(materials.resolve(fileId, 'folder'))) throw new Error('OPEN_FAILED')
  })

  handle('player:open', (lessonId: string) => ({
    // primeiro o banco: um id desconhecido não chega ao cache nem à URL
    ...learning.getLessonPlayback(lessonId),
    url: playback.open(lessonId)
  }))
  handle('player:saveProgress', (...[id, pos, dur]: Args<AppApi['player']['saveProgress']>) =>
    learning.saveProgress(id, pos, dur)
  )
  handle('player:setCompleted', (...[id, done]: Args<AppApi['player']['setCompleted']>) =>
    learning.setCompleted(id, done)
  )
  handle('player:setSpeed', (...[courseId, speed]: Args<AppApi['player']['setSpeed']>) =>
    learning.setCourseSpeed(courseId, speed)
  )
  handle('player:openExternally', async (lessonId: string) => {
    // openPath não rejeita: devolve a mensagem de erro
    if (await shell.openPath(await playback.exportLesson(lessonId))) throw new Error('OPEN_FAILED')
  })
}
