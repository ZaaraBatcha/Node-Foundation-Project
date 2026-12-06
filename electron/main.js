const { app, BrowserWindow, ipcMain, Menu } = require('electron')
const path = require('node:path')
const { loadEnv } = require('./env')
const { saveCache, readCache } = require('./cache')

// The app's data folder takes its name from here. Without this it is derived from
// package.json's "name" (node-foundation-project), which does not match the product
// name and would put configuration somewhere nobody expects.
app.setName('Briefing')

// Load .env before anything reads a key. Electron does not pass --env-file.
// Say where configuration came from: in a packaged app this is the difference
// between "works" and "silently has no credentials".
const envStatus = loadEnv()
if (envStatus.found && envStatus.applied.length > 0) {
  console.log(`[env] loaded ${envStatus.applied.join(', ')} from ${envStatus.path}`)
} else if (envStatus.found) {
  console.log(`[env] ${envStatus.path} found, but every key was already set by the environment`)
} else {
  console.warn(`[env] no configuration file at ${envStatus.path}`)
}

// Feature 0 requires the window to stay above other apps. A later ticket may
// relax this so the widget can sit in the background — flip this one flag.
const ALWAYS_ON_TOP = true

const WINDOW_SIZE = { width: 320, height: 480 }

let win = null

// One widget, one window. Without this, starting from the login item and then
// opening the app by hand would leave two copies running.
const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
}

/** A checkbox in the macOS menu bar — the widget has no settings UI of its own. */
function buildApplicationMenu() {
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    {
      label: 'Widget',
      submenu: [
        {
          label: 'Start at login',
          type: 'checkbox',
          checked: app.getLoginItemSettings().openAtLogin,
          click: (menuItem) => {
            // macOS stores this itself, so it survives restarts.
            app.setLoginItemSettings({ openAtLogin: menuItem.checked })
            console.log(`[login] Start at login: ${menuItem.checked}`)
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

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
  const { getAllTasks, collectItems } = require('./tasks')
  // Never throws: each source reports its own success or failure.
  const result = await getAllTasks()

  // Remember what the user saw, so the next launch can show it immediately.
  // collectItems covers every source — hardcoding notion+gmail is how the cache
  // silently fell behind when the page and calendar were added.
  const items = collectItems(result)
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

if (hasSingleInstanceLock) {
  app.on('second-instance', () => {
    // A second launch focuses the existing widget instead of opening another.
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })

  app.whenReady().then(() => {
    buildApplicationMenu()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  // Quit on macOS too: this is a widget, not a document app.
  app.quit()
})
