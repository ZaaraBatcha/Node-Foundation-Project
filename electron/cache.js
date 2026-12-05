// Local cache of the last successful briefing.
//
// Purpose: a refresh takes ~7 s (Notion + Gmail + orchestrator). At launch that is
// seven seconds of empty widget, which is exactly when it is glanced at. Render the
// last list immediately, refresh in the background.
//
// Plain JSON in the app's user-data directory rather than electron-store: the file
// format is trivial, and keeping it dependency-free means it can be tested without
// launching Electron.
//
const fs = require('node:fs')
const path = require('node:path')

// Bump when the item shape changes. An older cache is discarded, never rendered.
const CACHE_VERSION = 1
const FILE_NAME = 'briefing-cache.json'

const fileFor = (dir) => path.join(dir, FILE_NAME)

/**
 * @param {string} dir app.getPath('userData') in the app, a temp dir in tests
 * @param {Array<object>} items the merged, labelled items
 * @param {Date} [savedAt]
 */
function saveCache(dir, items, savedAt = new Date()) {
  if (!Array.isArray(items) || items.length === 0) return

  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    fileFor(dir),
    JSON.stringify({ version: CACHE_VERSION, savedAt: savedAt.toISOString(), items }, null, 2),
  )
}

/**
 * @param {string} dir
 * @returns {{savedAt: string, items: Array<object>} | null} null when absent,
 *          unreadable, or written by an older version
 */
function readCache(dir) {
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(fileFor(dir), 'utf8'))
  } catch {
    return null
  }

  if (parsed?.version !== CACHE_VERSION) return null
  if (!Array.isArray(parsed.items) || parsed.items.length === 0) return null
  if (typeof parsed.savedAt !== 'string') return null

  return { savedAt: parsed.savedAt, items: parsed.items }
}

/** Removes the cache, if any. Used when the shape changes. */
function clearCache(dir) {
  try {
    fs.rmSync(fileFor(dir))
  } catch {
    // Already gone — nothing to do.
  }
}

module.exports = { saveCache, readCache, clearCache, CACHE_VERSION, FILE_NAME }
