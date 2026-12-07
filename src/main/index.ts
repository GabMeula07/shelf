import { app, dialog, shell, BrowserWindow } from 'electron'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { openDatabase } from './platform/db/database'
import { CoverBackfill, ImportService } from './modules/import'
import { registerIpc } from './ipc'
import { isAppUrl, isExternalUrlAllowed } from './platform/navigation'
import { paths } from './platform/paths'
import { Settings } from './platform/settings'
import { CatalogRepository, CourseOrganizer, CoverStore } from './modules/catalog'
import { Learning, ProgressRepository } from './modules/learning'
import { Materials } from './modules/materials'
import { Playback } from './modules/playback'
import { quitAfter } from './platform/shutdown'
import { startOrQuit } from './platform/startup'
import { Identity, secrets } from './modules/identity'
import { TelegramConnection, createGramjsGateway } from './modules/telegram'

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
  const covers = new CoverStore(paths.coversDir())
  const learning = new Learning(catalog, new ProgressRepository(db), undefined, covers)
  const connection = new TelegramConnection(secrets, (creds, onSession, onFloodWait) =>
    createGramjsGateway(creds, onSession, {
      onFloodWait: (seconds) => {
        onFloodWait(seconds)
        broadcastFloodWait(seconds)
      }
    })
  )
  const playback = await Playback.start({
    db,
    settings,
    catalog,
    gateway: connection.gateway,
    cacheDir: paths.cacheDir(),
    tmpRoot: tmpdir()
  })
  const imports = new ImportService(connection.gateway, catalog, covers)
  const gw = connection.gateway
  const identity = new Identity(secrets, {
    isAuthorized: () => gw.isAuthorized(),
    sendCode: (phone) => gw.sendCode(phone),
    signIn: (code) => gw.signIn(code),
    checkPassword: (password) => gw.checkPassword(password),
    logOut: async () => {
      await gw.logOut?.()
    },
    reset: () => connection.close()
  })
  const materials = new Materials({
    db,
    catalog,
    gateway: connection.gateway,
    rootDir: paths.materialsDir(),
    tmpDir: tmpdir()
  })
  const coverBackfill = new CoverBackfill(connection.gateway, catalog, covers)
  registerIpc({
    identity,
    learning,
    playback,
    imports,
    coverBackfill,
    organizer: new CourseOrganizer(db),
    materials
  })

  // o cache se fecha antes: downloads e exportações que terminarem depois não tocam o banco
  app.on(
    'will-quit',
    quitAfter(
      async () => {
        materials.stop()
        await playback.stop()
        db.close()
      },
      () => app.quit()
    )
  )
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    title: 'Shelf',
    // barra própria (o app desenha a faixa; o sistema só põe os botões). 40 = --titlebar-h
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f1215', symbolColor: '#e8ecef', height: 40 },
    trafficLightPosition: { x: 14, y: 12 },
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
