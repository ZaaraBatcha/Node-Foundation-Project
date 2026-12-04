// One-time Google sign-in for the widget.
//
//   npm run gmail:auth
//
// Opens the browser, waits for Google to redirect back to 127.0.0.1, and saves the
// refresh token locally (gitignored). Read-only: the only scope requested is
// gmail.readonly. Later runs use the saved token and never open a browser, until it
// is revoked or expires.
//
import { createServer } from 'node:http'
import { exec } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { OAuth2Client } = require('google-auth-library')
const { ROOT, TOKEN_FILE, SCOPES, getClientCredentials, saveTokens } = require('../agents/gmail/auth.js')

const CONSENT_TIMEOUT_MS = 5 * 60 * 1000

const credentials = getClientCredentials()
if (!credentials) {
  console.error('✗ No OAuth client credentials found.')
  console.error('  Set GOOGLE_CREDENTIALS_FILE in .env, or GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET.')
  process.exit(1)
}

// Port 0 lets the OS pick a free port; Google allows any loopback port for
// Desktop app clients.
const server = createServer()
const state = randomBytes(16).toString('hex')

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address()
  const redirectUri = `http://127.0.0.1:${port}/oauth2callback`

  const client = new OAuth2Client({ ...credentials, redirectUri })

  const authUrl = client.generateAuthUrl({
    access_type: 'offline', // we need a refresh token
    prompt: 'consent', // force it even if previously granted
    scope: SCOPES,
    state,
  })

  console.log('Opening the browser for Google sign-in…\n')
  console.log('If it does not open, paste this into your browser:\n')
  console.log(`  ${authUrl}\n`)

  const opener =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open'
  exec(`${opener} "${authUrl}"`)

  server.on('request', async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`)
    if (url.pathname !== '/oauth2callback') {
      res.writeHead(404).end()
      return
    }

    const fail = (message) => {
      res.writeHead(400, { 'Content-Type': 'text/plain' })
      res.end(`${message}\n\nYou can close this tab.`)
      console.error(`\n✗ ${message}`)
      server.close()
      process.exit(1)
    }

    const error = url.searchParams.get('error')
    const code = url.searchParams.get('code')

    if (error) return fail(`Google returned an error: ${error}`)
    if (url.searchParams.get('state') !== state) {
      return fail('The sign-in response did not match this request.')
    }
    if (!code) return fail('No authorisation code in the response.')

    try {
      const { tokens } = await client.getToken(code)

      if (!tokens.refresh_token) {
        return fail(
          'Google did not return a refresh token. Revoke the app at myaccount.google.com/permissions, then run this again.',
        )
      }

      saveTokens(tokens)

      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('Signed in. You can close this tab and return to the terminal.')

      console.log('✓ Signed in.')
      console.log(`✓ Tokens saved to ${path.relative(ROOT, TOKEN_FILE)} (gitignored, owner-only)`)
      console.log(`✓ Scope: ${tokens.scope ?? '(none reported)'}`)
      console.log('\nNext: npm run gmail:check')
      server.close()
      process.exit(0)
    } catch (err) {
      return fail(`Could not exchange the code for a token: ${err?.message ?? err}`)
    }
  })
})

setTimeout(() => {
  console.error('\n✗ Timed out waiting for sign-in (5 minutes). Run npm run gmail:auth again.')
  server.close()
  process.exit(1)
}, CONSENT_TIMEOUT_MS).unref()
