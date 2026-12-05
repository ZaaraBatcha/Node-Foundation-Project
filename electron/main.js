const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const { loadEnv } = require('./env')
const { saveCache, readCache } = require('./cache')

// Load .env before anything reads a key. Electron does not pass --env-file.
loadEnv()

// Feature 0 requires the window to stay above other apps. A later ticket may
// relax this so the widget can sit in the background — flip this one flag.
const ALWAYS_ON_TOP = true

const WINDOW_SIZE = { width: 320, height: 480 }

let win = null

function createWindow() {
  win = new BrowserWindow({
    width: WINDOW_SIZE.width,
    height: WINDOW_SIZE.height,

    // Widget behaviour
    alwaysOnTop: ALWAYS_ON_TOP,
    frame: false, // no OS title bar; the page supplies its own drag strip
    resizable: false,
    maximizable: false,
    fullscreenable: false,

    // Rounded corners need a transparent window
    transparent: true,
    backgroundColor: '#00000000',

    // Wait for the first paint, otherwise a white rectangle flashes
    show: false,

    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // The page gets no direct Node or filesystem access
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  if (ALWAYS_ON_TOP) {
    // 'floating' keeps it above normal windows, including on other Spaces
    win.setAlwaysOnTop(true, 'floating')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  win.once('ready-to-show', () => win.show())

  // `npm run dev` sets this to the Vite server; `npm start` uses built files.
  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl) {
    win.loadURL(devServerUrl)
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  win.on('closed', () => {
    win = null
  })
}

// --- IPC: window controls ------------------------------------------------
// The page has no Node access, so it asks the main process to close the window.

ipcMain.on('window:close', () => {
  win?.close()
})

// --- IPC: tasks ----------------------------------------------------------
// The page asks for the list; the main process owns the Notion token and the
// Gemini key. Failures are returned as data, so the page can decide what to do
// rather than receiving an Electron error object.

ipcMain.handle('tasks:get', async () => {
  const { getAllTasks } = require('./tasks')
  // Never throws: each source reports its own success or failure.
  const result = await getAllTasks()

  // Remember what the user saw, so the next launch can show it immediately.
  const items = [...(result.notion.items ?? []), ...(result.gmail.items ?? [])]
  if (items.length > 0) {
    try {
      saveCache(app.getPath('userData'), items)
    } catch (error) {
      console.warn('[cache] Could not save the briefing:', error?.message ?? error)
    }
  }

  return result
})

// The last briefing, for an instant first paint. null when there is no usable cache.
ipcMain.handle('tasks:cached', () => {
  try {
    return readCache(app.getPath('userData'))
  } catch (error) {
    console.warn('[cache] Could not read the briefing:', error?.message ?? error)
    return null
  }
})

// --- App lifecycle -------------------------------------------------------

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  // Quit on macOS too: this is a widget, not a document app.
  app.quit()
})
