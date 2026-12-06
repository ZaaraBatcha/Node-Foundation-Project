// Shared Gmail auth plumbing: where the OAuth client lives and where the tokens go.
//
// Used by the scripts now, and by the Electron main process later — so the file
// locations are defined once.
//
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')

/**
 * Where configuration and tokens live.
 *
 * Development: the repo root. Packaged app: the app's user-data directory, because
 * the repo (and its .secrets/) does not exist inside the bundle.
 */
function dataDir() {
  if (process.env.WIDGET_DATA_DIR) return process.env.WIDGET_DATA_DIR

  if (process.versions.electron) {
    try {
      const { app } = require('electron')
      if (app?.isPackaged) return app.getPath('userData')
    } catch {
      // Not packaged, or electron unavailable.
    }
  }

  return ROOT
}

const TOKEN_DIR = path.join(dataDir(), '.secrets')
const TOKEN_FILE = path.join(TOKEN_DIR, 'gmail-tokens.json')

const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly']

/**
 * Client ID + secret, either from .env or from the JSON downloaded from Google
 * Cloud (`GOOGLE_CREDENTIALS_FILE`). Relative paths resolve from the repo root.
 * @returns {{ clientId: string, clientSecret: string } | null}
 */
function getClientCredentials() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  if (clientId && clientSecret) return { clientId, clientSecret }

  const file = process.env.GOOGLE_CREDENTIALS_FILE?.trim()
  if (!file) return null

  const absolute = path.isAbsolute(file) ? file : path.join(dataDir(), file)

  try {
    const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'))
    const installed = raw.installed ?? raw.web ?? raw
    if (installed.client_id && installed.client_secret) {
      return { clientId: installed.client_id, clientSecret: installed.client_secret }
    }
  } catch {
    return null
  }

  return null
}

/** @returns {object | null} the saved tokens, or null if there are none */
function readTokens() {
  try {
    return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'))
  } catch {
    return null
  }
}

/** Saves tokens with owner-only permissions. Never committed — .secrets/ is ignored. */
function saveTokens(tokens) {
  fs.mkdirSync(TOKEN_DIR, { recursive: true, mode: 0o700 })
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2), { mode: 0o600 })
}

module.exports = {
  ROOT,
  dataDir,
  TOKEN_DIR,
  TOKEN_FILE,
  SCOPES,
  getClientCredentials,
  readTokens,
  saveTokens,
}
