// Reads recent emails from Gmail and returns them as plain objects.
//
// Deliberately dumb: no filtering, no interpretation, no decisions about what
// matters. It only turns Gmail's nested MIME payloads into text the agent can read.
// (Same split as agents/notion/source.js — pinned P1.)
//
const { OAuth2Client } = require('google-auth-library')
const { google } = require('googleapis')
const { getClientCredentials, readTokens } = require('./auth')

const DEFAULT_QUERY = 'category:primary newer_than:14d'

// The window is time-based ("newer_than:14d") rather than a message count, so
// "recent" means recent. The cap only exists so a flooded inbox cannot blow up the
// request; older confirmations would otherwise drop out of the list silently.
const DEFAULT_MAX_RESULTS = 30

// Enough of an email to spot a deadline or a request; not the whole newsletter.
const MAX_BODY_CHARS = 1200

/** Removes markup, styles and scripts so the agent reads words, not CSS. */
function stripHtml(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Walks the MIME tree and returns the best plain-text body it can find. */
function extractBody(payload) {
  if (!payload) return ''

  const decode = (data) => {
    if (!data) return ''
    try {
      return Buffer.from(data, 'base64').toString('utf8')
    } catch {
      return ''
    }
  }

  if (payload.body?.data) {
    const text = decode(payload.body.data)
    // Single-part HTML messages arrive here directly, not as a nested part.
    return payload.mimeType === 'text/html' ? stripHtml(text) : text
  }

  const parts = payload.parts ?? []

  const plain = parts.find((part) => part.mimeType === 'text/plain')
  if (plain) return extractBody(plain)

  const html = parts.find((part) => part.mimeType === 'text/html')
  if (html) return extractBody(html)

  // Nested multipart: try the children in order.
  for (const part of parts) {
    const nested = extractBody(part)
    if (nested.trim()) return nested
  }

  return ''
}

const header = (headers, name) =>
  headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? ''

/**
 * Read recent emails.
 *
 * @param {{ query?: string, maxResults?: number, tokens?: object }} [options]
 * @returns {Promise<Array<{id: string, from: string, subject: string, date: string, snippet: string, body: string}>>}
 */
async function readRecentEmails(options = {}) {
  const credentials = getClientCredentials()
  if (!credentials) throw new Error('readRecentEmails: missing OAuth client credentials')

  const tokens = options.tokens ?? readTokens()
  if (!tokens) throw new Error('readRecentEmails: no saved Gmail tokens — run npm run gmail:auth')

  const auth = new OAuth2Client(credentials)
  auth.setCredentials(tokens)

  const gmail = google.gmail({ version: 'v1', auth })

  const list = await gmail.users.messages.list({
    userId: 'me',
    q: options.query ?? DEFAULT_QUERY,
    maxResults: options.maxResults ?? DEFAULT_MAX_RESULTS,
  })

  const messages = list.data.messages ?? []
  const emails = []

  for (const { id } of messages) {
    const message = await gmail.users.messages.get({ userId: 'me', id, format: 'full' })
    const payload = message.data.payload
    const headers = payload?.headers

    const body = extractBody(payload).replace(/\s+/g, ' ').trim().slice(0, MAX_BODY_CHARS)

    emails.push({
      id,
      threadId: message.data.threadId,
      from: header(headers, 'From'),
      subject: header(headers, 'Subject') || '(no subject)',
      date: header(headers, 'Date') ? new Date(header(headers, 'Date')).toISOString().slice(0, 10) : '',
      snippet: message.data.snippet ?? '',
      body,
    })
  }

  return emails
}

module.exports = { readRecentEmails, extractBody, DEFAULT_QUERY, DEFAULT_MAX_RESULTS }
