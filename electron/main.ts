import { app, BrowserWindow, dialog, shell } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { closeDatabase, initDatabase } from './db/connection'
import { registerIpcHandlers } from './ipc'
import { createLogger } from '../src/utils/logger'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const log = createLogger('main')

// Project .env in development; a .env in the user-data folder for installed builds.
dotenv.config()
dotenv.config({ path: path.join(app.getPath('userData'), '.env') })

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    title: 'Bakery Billing',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Never let the renderer open arbitrary windows; send links to the OS browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (DEV_SERVER_URL) win.loadURL(DEV_SERVER_URL)
  else win.loadFile(path.join(__dirname, '../dist/index.html'))
}

app.whenReady().then(async () => {
  registerIpcHandlers()
  try {
    await initDatabase()
  } catch (err) {
    log.error('Database connection failed', err)
    dialog.showErrorBox(
      'Cannot connect to MySQL',
      `${err instanceof Error ? err.message : err}\n\nCheck MYSQL_* settings in your .env file and that MySQL is running.`,
    )
    app.quit()
    return
  }
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void closeDatabase()
})
