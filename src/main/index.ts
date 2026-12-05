import { app, dialog, shell, BrowserWindow } from 'electron'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { openDatabase } from './platform/db/database'
import { ImportService } from './import/import-service'
import { registerIpc } from './ipc'
import { BlockCache } from './media/block-cache'
import { LessonExports, lessonResolver } from './media/lesson-media'
import { MediaServer } from './media/media-server'
import { isAppUrl, isExternalUrlAllowed } from './platform/navigation'
import { paths } from './platform/paths'
import { Settings } from './platform/settings'
import { CatalogRepository } from './modules/catalog'
import { Learning, ProgressRepository } from './modules/learning'
import { CACHE_LIMIT_DEFAULT_BYTES, CACHE_LIMIT_SETTING, CacheIndex } from './modules/playback'
import { startOrQuit } from './platform/startup'
import { TelegramConnection, createGramjsGateway, secrets } from './modules/telegram'

function broadcastFloodWait(seconds: number): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('import:floodWait', seconds)
  }
}

// Nada aqui abre conexão com o Telegram: isso fica para o primeiro uso.
async function startServices(): Promise<void> {
  const db = openDatabase(paths.db())
  const settings = new Settings(db)
  const catalog = new CatalogRepository(db)
  const learning = new Learning(catalog, new ProgressRepository(db))
  if (settings.get(CACHE_LIMIT_SETTING) === null) {
    settings.set(CACHE_LIMIT_SETTING, String(CACHE_LIMIT_DEFAULT_BYTES))
  }
  const cache = new BlockCache(paths.cacheDir(), new CacheIndex(db), settings)
  const connection = new TelegramConnection(secrets, (creds, onSession, onFloodWait) =>
    createGramjsGateway(creds, onSession, {
      onFloodWait: (seconds) => {
        onFloodWait(seconds)
        broadcastFloodWait(seconds)
      }
    })
  )
  const server = new MediaServer(cache, lessonResolver(catalog, connection.gateway))
  await server.start()
  const imports = new ImportService(connection.gateway, catalog)
  LessonExports.removeLeftovers(tmpdir())
  const exports = new LessonExports(tmpdir())
  registerIpc({ catalog, learning, cache, server, connection, imports, exports })

  app.on('will-quit', () => {
    // stop() derruba as conexões na hora; não há o que esperar
    void server.stop()
    db.close()
    exports.dispose()
  })
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrlAllowed(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // HMR em desenvolvimento; arquivo local em produção.
  const devUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
  const page = join(__dirname, '../renderer/index.html')
  const appUrl = devUrl ?? pathToFileURL(page).href

  // A janela nunca sai do app: o preload daria window.api a qualquer página.
  mainWindow.webContents.on('will-navigate', (event) => {
    if (!isAppUrl(event.url, appUrl)) event.preventDefault()
  })

  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(page)
  }
}

function focusWindow(): void {
  const [window] = BrowserWindow.getAllWindows()
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

// Antes de qualquer trabalho: uma segunda instância apagaria as exportações da primeira
// e disputaria o banco e o cache com ela.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', focusWindow)

  app.whenReady().then(async () => {
    // F12 abre o DevTools em desenvolvimento.
    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    // o servidor de mídia e o IPC precisam existir antes da janela
    await startOrQuit(startServices, {
      openWindow: createWindow,
      showError: (title, message) => dialog.showErrorBox(title, message),
      quit: () => app.quit()
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
