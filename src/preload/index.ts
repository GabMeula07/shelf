import { contextBridge } from 'electron'

// A API do app é exposta ao renderer somente por window.api.
const api = {}

contextBridge.exposeInMainWorld('api', api)
