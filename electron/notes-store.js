// Notes and reminders — the only things the widget writes.
//
// Everything from Notion and Gmail stays read-only: this file is a scratchpad that
// lives in the app's data folder, next to the briefing cache. Plain JSON, no
// dependency, so the store can be tested without launching Electron.
//
//   {
//     "version": 1,
//     "itemNotes": { "<item id>": { "text": "...", "updatedAt": "..." } },
//     "reminders": [ { "id", "text", "createdAt", "done" } ],
//     "dismissed": [ { "id", "title", "source", "hiddenAt" } ],
//     "purged": [ { "id", "title", "source", "purgedAt" } ]
//   }
//
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

const VERSION = 1
const FILE_NAME = 'briefing-notes.json'

// Kept short on purpose: these are glanceable lines, not documents.
const MAX_NOTE_LENGTH = 500
const MAX_REMINDER_LENGTH = 200
const MAX_REMINDERS = 100

const fileFor = (dir) => path.join(dir, FILE_NAME)

const emptyState = () => ({ version: VERSION, itemNotes: {}, reminders: [], dismissed: [], purged: [] })

function isReminder(value) {
  return (
    value &&
    typeof value.id === 'string' &&
    typeof value.text === 'string' &&
    value.text.trim() !== '' &&
    typeof value.createdAt === 'string'
  )
}

/**
 * The stored state, or an empty one. A corrupt or older file is ignored rather than
 * thrown: losing notes is bad, failing to open the widget because of them is worse.
 *
 * @param {string} dir app.getPath('userData') in the app, a temp dir in tests
 * @returns {{version: number, expanded: boolean, itemNotes: Record<string, {text: string, updatedAt: string}>, reminders: Array<{id: string, text: string, createdAt: string, done: boolean}>}}
 */
function readState(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(fileFor(dir), 'utf8'))
    if (!parsed || parsed.version !== VERSION) return emptyState()

    const itemNotes = {}
    if (parsed.itemNotes && typeof parsed.itemNotes === 'object') {
      for (const [id, note] of Object.entries(parsed.itemNotes)) {
        if (note && typeof note.text === 'string' && note.text.trim() !== '') {
          itemNotes[id] = {
            text: note.text.slice(0, MAX_NOTE_LENGTH),
            updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : new Date(0).toISOString(),
          }
        }
      }
    }

    return {
      version: VERSION,
      itemNotes,
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders.filter(isReminder) : [],
      dismissed: Array.isArray(parsed.dismissed)
        ? parsed.dismissed.filter(
            (entry) => entry && typeof entry.id === 'string' && entry.id !== '',
          )
        : [],
      purged: Array.isArray(parsed.purged)
        ? parsed.purged.filter((entry) => entry && typeof entry.id === 'string' && entry.id !== '')
        : [],
    }
  } catch {
    return emptyState()
  }
}

/** Write via a temp file + rename, so a crash cannot leave half a JSON file. */
function writeState(dir, state) {
  fs.mkdirSync(dir, { recursive: true })
  const target = fileFor(dir)
  const temporary = `${target}.tmp`
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2))
  fs.renameSync(temporary, target)
}

const clean = (value, max) => String(value ?? '').trim().slice(0, max)

/**
 * Attach (or clear) a note on one item. The note is keyed by item id so it follows
 * the task across refreshes; an empty text deletes the note.
 */
function saveNote(dir, itemId, text) {
  const state = readState(dir)
  if (typeof itemId !== 'string' || itemId === '') return state

  const value = clean(text, MAX_NOTE_LENGTH)
  if (value) {
    state.itemNotes[itemId] = { text: value, updatedAt: new Date().toISOString() }
  } else {
    delete state.itemNotes[itemId]
  }

  writeState(dir, state)
  return state
}

/** Free-standing reminders, newest first. Empty text is ignored, not stored. */
function addReminder(dir, text, createdAt = new Date()) {
  const state = readState(dir)
  const value = clean(text, MAX_REMINDER_LENGTH)
  if (!value || state.reminders.length >= MAX_REMINDERS) return state

  state.reminders.unshift({
    id: randomUUID(),
    text: value,
    createdAt: createdAt.toISOString(),
    done: false,
  })

  writeState(dir, state)
  return state
}

function toggleReminder(dir, id) {
  const state = readState(dir)
  const reminder = state.reminders.find((entry) => entry.id === id)
  if (reminder) {
    reminder.done = !reminder.done
    writeState(dir, state)
  }
  return state
}

function removeReminder(dir, id) {
  const state = readState(dir)
  const next = state.reminders.filter((entry) => entry.id !== id)
  if (next.length !== state.reminders.length) {
    state.reminders = next
    writeState(dir, state)
  }
  return state
}


// --- Dismissed emails ------------------------------------------------------
//
// A briefing shows what arrived, not only what is a task. An email that is not one
// can be hidden from the list — locally, by id, without touching Gmail. The title is
// kept so the item can be restored from the Reminders tab.

const MAX_DISMISSED = 200

/**
 * Hide one item from the briefing. Idempotent: dismissing twice does not duplicate.
 * @param {{ id: string, title?: string, source?: string }} item
 */
function dismissItem(dir, item) {
  const state = readState(dir)
  if (!item || typeof item.id !== 'string' || item.id === '') return state
  if (state.dismissed.some((entry) => entry.id === item.id)) return state

  state.dismissed.unshift({
    id: item.id,
    title: clean(item.title, 200),
    source: clean(item.source, 20),
    hiddenAt: new Date().toISOString(),
  })

  // Oldest fall off rather than growing forever.
  state.dismissed = state.dismissed.slice(0, MAX_DISMISSED)

  writeState(dir, state)
  return state
}

/**
 * Remove a deleted item for good. The id goes on a purge list that is filtered out
 * *before* the list is built, so a refresh that still returns the task cannot bring
 * it back. This is the only irreversible action in the widget.
 */
function purgeItem(dir, id) {
  const state = readState(dir)
  if (typeof id !== 'string' || id === '') return state

  const entry = state.dismissed.find((item) => item.id === id)
  state.dismissed = state.dismissed.filter((item) => item.id !== id)

  if (!state.purged.some((item) => item.id === id)) {
    state.purged.unshift({
      id,
      title: entry?.title ?? '',
      source: entry?.source ?? '',
      purgedAt: new Date().toISOString(),
    })
    state.purged = state.purged.slice(0, MAX_DISMISSED)
  }

  writeState(dir, state)
  return state
}

function restoreItem(dir, id) {
  const state = readState(dir)
  const next = state.dismissed.filter((entry) => entry.id !== id)
  if (next.length !== state.dismissed.length) {
    state.dismissed = next
    writeState(dir, state)
  }
  return state
}

module.exports = {
  readState,
  writeState,
  saveNote,
  addReminder,
  toggleReminder,
  removeReminder,
  dismissItem,
  restoreItem,
  purgeItem,
  emptyState,
  MAX_NOTE_LENGTH,
  MAX_REMINDER_LENGTH,
  MAX_REMINDERS,
  MAX_DISMISSED,
  FILE_NAME,
  VERSION,
}
