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

  // Compact ↔ expanded. The main process resizes; this resolves to the new state.
  setExpanded: (expanded) => ipcRenderer.invoke('window:expand', expanded),

  // Notes and reminders live on this Mac only. Every call returns the whole state.
  getNotes: () => ipcRenderer.invoke('notes:get'),
  saveNote: (itemId, text) => ipcRenderer.invoke('notes:save', itemId, text),
  addReminder: (text) => ipcRenderer.invoke('reminders:add', text),
  toggleReminder: (id) => ipcRenderer.invoke('reminders:toggle', id),
  removeReminder: (id) => ipcRenderer.invoke('reminders:remove', id),

  // Emails that are not tasks can be hidden from the briefing; restorable.
  dismissItem: (item) => ipcRenderer.invoke('items:dismiss', item),
  restoreItem: (id) => ipcRenderer.invoke('items:restore', id),
  purgeItem: (id) => ipcRenderer.invoke('items:purge', id),
})
