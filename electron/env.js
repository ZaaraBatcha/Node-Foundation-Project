// Minimal .env loader for the Electron main process.
//
// The renderer and main process are launched by Electron, not by `npm run`, so
// they never see the `--env-file` flag. Without this the Notion token and Gemini
// key would simply be undefined at runtime.
//
// Deliberately small: KEY=VALUE lines, # comments, optional surrounding quotes.
// Existing environment variables always win, so a shell override still works.
//
const fs = require('node:fs')
const path = require('node:path')

/**
 * Where .env lives.
 *
 * In development that is the repo root. A packaged app has no repo, so its
 * configuration lives in the app's user-data directory instead.
 */
function defaultEnvPath() {
  if (process.env.WIDGET_ENV_FILE) return process.env.WIDGET_ENV_FILE

  if (process.versions.electron) {
    try {
      const { app } = require('electron')
      if (app?.isPackaged) return path.join(app.getPath('userData'), '.env')
    } catch {
      // Not in a packaged app, or electron is unavailable: fall through.
    }
  }

  return path.join(__dirname, '..', '.env')
}

function parseEnv(text) {
  const values = {}

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const separator = trimmed.indexOf('=')
    if (separator === -1) continue

    const key = trimmed.slice(0, separator).trim()
    if (!key) continue

    let value = trimmed.slice(separator + 1).trim()
    const quoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    if (quoted) value = value.slice(1, -1)

    values[key] = value
  }

  return values
}

/**
 * Load .env into process.env.
 * @returns {{ found: boolean, path: string, applied: string[] }}
 */
function loadEnv(filePath = defaultEnvPath()) {
  if (!fs.existsSync(filePath)) {
    return { found: false, path: filePath, applied: [] }
  }

  const values = parseEnv(fs.readFileSync(filePath, 'utf8'))
  const applied = []

  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) {
      process.env[key] = value
      applied.push(key)
    }
  }

  return { found: true, path: filePath, applied }
}

module.exports = { loadEnv, parseEnv, defaultEnvPath }
