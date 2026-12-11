const { app, BrowserWindow, ipcMain, Menu, screen, shell } = require('electron')
const path = require('node:path')
const { loadEnv } = require('./env')
const { saveCache, readCache } = require('./cache')
const {
  readState,
  saveNote,
  addReminder,
  toggleReminder,
  removeReminder,
  dismissItem,
  restoreItem,
  purgeItem,
} = require('./notes-store')

// The app's data folder takes its name from here. Without this it is derived from
// package.json's "name" (node-foundation-project), which does not match the product
// name and would put configuration somewhere nobody expects.
app.setName('Deskmate')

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

// Compact is the widget; expanded shows the three columns, the tabs and the notes.
// 700 rather than 740: the scene keeps its 336:124 aspect ratio, and the columns get
// the rest.
const WINDOW_SIZE = { width: 360, height: 540 }
const EXPANDED_SIZE = { width: 760, height: 684 }
// The chick view: a 96px square, only the chick. Keep in sync with src/lib/views.mjs.
const CHICK_SIZE = { width: 96, height: 96 }

const SIZES = {
  compact: WINDOW_SIZE,
  expanded: EXPANDED_SIZE,
  chick: CHICK_SIZE,
}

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

/**
 * Move the window between the two sizes.
 *
 * The animation itself happens in the page: the window is transparent, so the
 * widget can grow inside it with a CSS transition (smooth, no window-server
 * stutter) while the bounds are changed once. Electron's native
 * `setBounds(bounds, true)` is a no-op for this window, verified on this build.
 *
 * The target is centred on the current window, so the widget appears to expand
 * diagonally in both directions.
 */
function resizeWindow(size) {
  if (!win) return

  const from = win.getBounds()
  const display = screen.getDisplayMatching(from)
  const area = display.workArea

  const centreX = from.x + from.width / 2
  const centreY = from.y + from.height / 2

  const target = {
    x: Math.round(
      Math.min(Math.max(centreX - size.width / 2, area.x), area.x + area.width - size.width),
    ),
    y: Math.round(
      Math.min(Math.max(centreY - size.height / 2, area.y), area.y + area.height - size.height),
    ),
    width: size.width,
    height: size.height,
  }

  win.setBounds(target)
  console.log(`[window] ${target.width}×${target.height} at ${target.x},${target.y}`)
}

/**
 * Open a mail link in the user's browser, never inside the widget. Only Gmail links
 * are allowed; anything else is ignored rather than handed to the OS.
 */
function openExternal(url) {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' && parsed.hostname === 'mail.google.com') {
      shell.openExternal(url)
    }
  } catch {
    // A malformed URL is not worth a dialog; the click simply does nothing.
  }
}

function createWindow() {
  // Opens as the chick: the smallest thing that can sit on top all day. Clicking him
  // (or ⌘E) opens the default view.
  win = new BrowserWindow({
    width: CHICK_SIZE.width,
    height: CHICK_SIZE.height,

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
      // A widget gets occluded (another Space, a full-screen app). Chromium then
      // throttles timers to 1s, which stalls the expand animation half-way and makes
      // the 60s sky tick late. Nothing here is expensive enough to need throttling.
      backgroundThrottling: false,
    },
  })

  if (ALWAYS_ON_TOP) {
    // 'floating' keeps it above normal windows, including on other Spaces
    win.setAlwaysOnTop(true, 'floating')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  // The popup's "Open in Gmail" is a normal anchor with target=_blank. Without this,
  // Electron would open a second BrowserWindow with the email inside the widget.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault()
    openExternal(url)
  })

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

// --- IPC: window size ----------------------------------------------------
// The page asks; the main process owns the window. Persisting the choice means the
// widget opens the same size it was left.

ipcMain.handle('window:view', (_event, view) => {
  const next = SIZES[view] ? view : 'compact'
  resizeWindow(SIZES[next])
  return next
})

// --- IPC: notes and reminders -------------------------------------------
// Local-only data. Each handler returns the whole state, so the page never has to
// reconstruct it and cannot drift from what is on disk.

const dataDir = () => app.getPath('userData')

ipcMain.handle('notes:get', () => readState(dataDir()))

ipcMain.handle('notes:save', (_event, itemId, text) => saveNote(dataDir(), itemId, text))

ipcMain.handle('reminders:add', (_event, text) => addReminder(dataDir(), text))

ipcMain.handle('reminders:toggle', (_event, id) => toggleReminder(dataDir(), id))

ipcMain.handle('reminders:remove', (_event, id) => removeReminder(dataDir(), id))

ipcMain.handle('items:dismiss', (_event, item) => dismissItem(dataDir(), item))

ipcMain.handle('items:restore', (_event, id) => restoreItem(dataDir(), id))

ipcMain.handle('items:purge', (_event, id) => purgeItem(dataDir(), id))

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
