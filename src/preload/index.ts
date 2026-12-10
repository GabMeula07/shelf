import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppApi } from '../shared/api'
import { fromInvokeError } from '../shared/errors'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return await ipcRenderer.invoke(channel, ...args)
  } catch (error) {
    throw fromInvokeError(error)
  }
}

// O callback recebe só o valor, nunca o evento do Electron.
function subscribe(channel: string, cb: (value: number) => void): () => void {
  const listener = (_: IpcRendererEvent, value: number): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

// A API do app é exposta ao renderer somente por window.api.
const api: AppApi = {
  auth: {
    status: () => invoke('auth:status'),
    setCredentials: (apiId, apiHash) => invoke('auth:setCredentials', apiId, apiHash),
    sendCode: (phone) => invoke('auth:sendCode', phone),
    signIn: (code) => invoke('auth:signIn', code),
    checkPassword: (password) => invoke('auth:checkPassword', password),
    signOut: () => invoke('auth:signOut')
  },
  chats: { list: () => invoke('chats:list'), photo: (id) => invoke('chats:photo', id) },
  import: {
    analyze: (chat) => invoke('import:analyze', chat),
    cancel: () => invoke('import:cancel'),
    save: (draftId, options) => invoke('import:save', draftId, options),
    onProgress: (cb) => subscribe('import:progress', cb),
    onFloodWait: (cb) => subscribe('import:floodWait', cb)
  },
  library: {
    list: () => invoke('library:list'),
    course: (id) => invoke('library:course', id)
  },
  organize: {
    renameCourse: (id, title) => invoke('organize:renameCourse', id, title),
    renameNode: (id, title) => invoke('organize:renameNode', id, title),
    renameLesson: (id, title) => invoke('organize:renameLesson', id, title),
    createModule: (courseId, title) => invoke('organize:createModule', courseId, title),
    moveNode: (id, parentId, position) => invoke('organize:moveNode', id, parentId, position),
    moveLesson: (id, nodeId, position) => invoke('organize:moveLesson', id, nodeId, position),
    deleteModule: (id) => invoke('organize:deleteModule', id)
  },
  cache: {
    usage: () => invoke('cache:usage'),
    setLimit: (bytes) => invoke('cache:setLimit', bytes)
  },
  offline: {
    list: () => invoke('offline:list'),
    make: (nodeId) => invoke('offline:make', nodeId),
    release: (nodeId) => invoke('offline:release', nodeId)
  },
  materials: {
    list: (courseId) => invoke('materials:list', courseId),
    download: (courseId, packageId) => invoke('materials:download', courseId, packageId),
    forLesson: (lessonId) => invoke('materials:forLesson', lessonId),
    link: (fileId, kind, id) => invoke('materials:link', fileId, kind, id),
    open: (fileId) => invoke('materials:open', fileId),
    openFolder: (fileId) => invoke('materials:openFolder', fileId)
  },
  player: {
    open: (lessonId) => invoke('player:open', lessonId),
    saveProgress: (lessonId, positionSec, durationSec) =>
      invoke('player:saveProgress', lessonId, positionSec, durationSec),
    setCompleted: (lessonId, completed) => invoke('player:setCompleted', lessonId, completed),
    setSpeed: (courseId, speed) => invoke('player:setSpeed', courseId, speed),
    openExternally: (lessonId) => invoke('player:openExternally', lessonId)
  }
}

contextBridge.exposeInMainWorld('api', api)
