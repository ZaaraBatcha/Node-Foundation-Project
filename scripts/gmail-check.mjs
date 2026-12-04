// Feature-3, first ticket: prove the app can read Gmail, read-only.
//
//   npm run gmail:check
//
// Prints the subjects of recent emails. Nothing is modified, sent or marked read —
// the saved credentials only carry gmail.readonly.
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { OAuth2Client } = require('google-auth-library')
const { google } = require('googleapis')
const { classifyError } = require('../agents/notion/errors.js')
const { getClientCredentials, readTokens } = require('../agents/gmail/auth.js')

const QUERY = 'category:primary newer_than:14d'
const MAX_RESULTS = 10

function requireTokens() {
  const tokens = readTokens()
  if (!tokens) {
    console.error('✗ No Gmail credentials found.')
    console.error('  Run `npm run gmail:auth` first — it opens the browser once.')
    process.exit(1)
  }
  return tokens
}

function header(headers, name) {
  const found = headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())
  return found?.value ?? ''
}

function describe(error) {
  const code = error?.response?.data?.error ?? error?.code

  if (code === 'invalid_grant') {
    return 'The saved Google sign-in is no longer valid (revoked, or expired while the app was in Testing). Run `npm run gmail:auth` to sign in again.'
  }
  if (error?.response?.status === 403) {
    return 'Google refused the request (403). Usually the Gmail API is not enabled for this project, or the quota is exhausted.'
  }
  if (error?.response?.status === 429) {
    return 'Gmail rate limit reached (429). Wait a minute and try again.'
  }

  const kind = classifyError(error)
  if (kind === 'offline') return 'Could not reach Gmail. Check your internet connection.'

  return `Unexpected error: ${error?.message ?? error}`
}

async function main() {
  const credentials = getClientCredentials()
  if (!credentials) {
    console.error('✗ No OAuth client credentials found — check GOOGLE_CREDENTIALS_FILE in .env.')
    process.exit(1)
  }

  const auth = new OAuth2Client(credentials)
  auth.setCredentials(requireTokens())

  const gmail = google.gmail({ version: 'v1', auth })

  const list = await gmail.users.messages.list({ userId: 'me', q: QUERY, maxResults: MAX_RESULTS })
  const messages = list.data.messages ?? []

  if (messages.length === 0) {
    console.error(`✗ No emails matched "${QUERY}".`)
    process.exit(1)
  }

  const rows = []
  for (const { id } of messages) {
    const message = await gmail.users.messages.get({
      userId: 'me',
      id,
      format: 'metadata',
      metadataHeaders: ['Subject', 'From', 'Date'],
    })
    const headers = message.data.payload?.headers
    rows.push({
      id,
      subject: header(headers, 'Subject') || '(no subject)',
      from: header(headers, 'From'),
      date: header(headers, 'Date'),
    })
  }

  console.log(`Query: ${QUERY}`)
  console.log(`${rows.length} message(s):\n`)

  for (const row of rows) {
    const when = row.date ? new Date(row.date).toISOString().slice(0, 10) : '     no date'
    const from = row.from.replace(/<.*>/, '').trim().slice(0, 24)
    console.log(`  ${when}  ${from.padEnd(24)}  ${row.subject}`)
  }

  if (rows.length < 3) {
    console.error(`\n✗ Expected at least 3 emails, got ${rows.length}.`)
    process.exit(1)
  }

  console.log(`\n✓ Gmail is readable (read-only). ${rows.length} messages, no writes made.`)
}

main().catch((error) => {
  console.error('\n✗ Could not read Gmail.')
  console.error(`  ${describe(error)}`)
  const detail = error?.response?.data?.error_description ?? error?.message
  if (detail) console.error(`  (detail: ${detail})`)
  process.exit(1)
})
