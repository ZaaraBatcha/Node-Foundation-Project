const { contextBridge, ipcRenderer } = require('electron')

// The only bridge between the React page and the main process.
// Anything not listed here is unreachable from the page.
contextBridge.exposeInMainWorld('widget', {
  close: () => ipcRenderer.send('window:close'),

  // Asks the main process for the task list. Resolves to
  // { ok: true, items } or { ok: false, error }.
  getTasks: () => ipcRenderer.invoke('tasks:get'),

  // The last saved briefing, or null. Used for an instant first paint.
  getCachedTasks: () => ipcRenderer.invoke('tasks:cached'),
})
