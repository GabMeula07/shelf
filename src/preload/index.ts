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
    checkPassword: (password) => invoke('auth:checkPassword', password)
  },
  chats: { list: () => invoke('chats:list') },
  import: {
    analyze: (chat) => invoke('import:analyze', chat),
    cancelAnalyze: () => invoke('import:cancelAnalyze'),
    save: (draftId) => invoke('import:save', draftId),
    discard: (draftId) => invoke('import:discard', draftId),
    onProgress: (cb) => subscribe('import:progress', cb),
    onFloodWait: (cb) => subscribe('import:floodWait', cb)
  },
  library: {
    list: () => invoke('library:list'),
    course: (id) => invoke('library:course', id)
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
