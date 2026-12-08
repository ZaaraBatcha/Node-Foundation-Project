// The Gmail agent: recent emails in, the few actionable ones out.
//
// No shared llm.js wrapper (mentor's guidance, pinned P2) — like the Notion agent,
// this file owns its prompt, schema and API call.
//
const { GoogleGenAI, Type } = require('@google/genai')
const { GMAIL_AGENT_PROMPT } = require('./gmail/prompt')
const { withRetry } = require('./retry')
const { REQUEST_TIMEOUT_MS } = require('./limits')

// Must stay in step with agents/notion.js: same model, same availability.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          due: { type: Type.STRING },
          start: { type: Type.STRING },
          end: { type: Type.STRING },
          status: { type: Type.STRING },
          module: { type: Type.STRING },
          source: { type: Type.STRING },
        },
        required: ['id', 'title', 'due', 'start', 'end', 'status', 'module', 'source'],
        propertyOrdering: ['id', 'title', 'due', 'start', 'end', 'status', 'module', 'source'],
      },
    },
  },
  required: ['items'],
  propertyOrdering: ['items'],
}

class GmailAgentError extends Error {
  constructor(message, options) {
    super(message, options)
    this.name = 'GmailAgentError'
  }
}

/** Only the fields the prompt describes — no internal or duplicated data. */
const toPromptEmail = (email) => ({
  id: email.id,
  from: email.from,
  subject: email.subject,
  date: email.date,
  snippet: email.snippet,
  body: email.body,
})

/**
 * @param {Array<object>} emails  from agents/gmail/source.js
 * @param {{ apiKey?: string, model?: string }} [options]
 * @returns {Promise<{ items: Array<object> }>}
 */
async function extractGmailItems(emails, options = {}) {
  if (!Array.isArray(emails)) throw new GmailAgentError('extractGmailItems: emails must be an array')

  // Nothing to judge is a valid outcome, not an error.
  if (emails.length === 0) return { items: [] }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new GmailAgentError('Missing GEMINI_API_KEY — add it to .env (see .env.example)')
  }

  const model = options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_MODEL
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS } })

  let response
  try {
    response = await withRetry(
      () =>
        ai.models.generateContent({
          model,
          // The date goes with the emails so "has this already happened?" is
          // answerable — the model has no clock of its own.
          contents: JSON.stringify(
            { today: new Date().toISOString().slice(0, 10), emails: emails.map(toPromptEmail) },
            null,
            2,
          ),
          config: {
            systemInstruction: GMAIL_AGENT_PROMPT,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0,
          },
        }),
      {
        onRetry: (attempt, error) =>
          console.warn(`[gmail] Gemini unavailable (attempt ${attempt}), retrying: ${String(error.message).slice(0, 70)}`),
      },
    )
  } catch (error) {
    throw new GmailAgentError(`Gemini request failed: ${error?.message ?? error}`, { cause: error })
  }

  const allowedIds = new Set(emails.map((email) => email.id))
  const parsed = parseAgentResponse(response.text, allowedIds)
  return { items: dedupeItems(parsed.items, emails) }
}

/**
 * Parse and check the model's answer. A hallucinated id or a missing title is an
 * error rather than something that silently reaches the widget.
 */
function parseAgentResponse(text, allowedIds) {
  const raw = String(text ?? '').trim()

  if (!raw) throw new GmailAgentError('Gemini returned an empty response')

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new GmailAgentError(`Gemini did not return valid JSON. First 200 chars: ${raw.slice(0, 200)}`)
  }

  if (!parsed || !Array.isArray(parsed.items)) {
    throw new GmailAgentError('Gemini response is missing an "items" array')
  }

  const seen = new Set()
  const items = []

  parsed.items.forEach((item, index) => {
    // A malformed row is dropped, not fatal: losing one row is better than
    // discarding every Gmail item or showing an error the user cannot act on.
    if (typeof item?.title !== 'string' || !item.title.trim()) {
      console.warn(`[gmail] Dropping item ${index}: no title`)
      return
    }
    if (typeof item.id !== 'string' || !item.id) {
      console.warn(`[gmail] Dropping item ${index}: no id`)
      return
    }
    if (allowedIds && !allowedIds.has(item.id)) {
      console.warn(`[gmail] Dropping item ${index}: unknown email id ${item.id}`)
      return
    }
    if (seen.has(item.id)) return // the same email twice is noise, not a failure
    seen.add(item.id)

    items.push({
      id: item.id,
      title: item.title,
      due: String(item.due ?? ''),
      start: String(item.start ?? ''),
      end: String(item.end ?? ''),
      status: String(item.status ?? ''),
      module: String(item.module ?? ''),
      source: 'gmail',
    })
  })

  return { items }
}

/**
 * One row per thing, whatever the email.
 *
 * - Events: a confirmation, an invitation and a "starting in 1 hour" reminder
 *   share a start time but have different subjects, so the start time is the key.
 * - Tasks: a conversation produces several emails with the same subject, so the
 *   Gmail thread is the key. Otherwise the same message appears twice.
 *
 * The list is newest-first, so the newest message of a thread wins; if an event
 * row lacks an end time, the first duplicate that has one fills the gap.
 */
function dedupeItems(items, emails = []) {
  const threadById = new Map(emails.map((email) => [email.id, email.threadId]))
  const byKey = new Map()
  const result = []

  for (const item of items) {
    const key = item.start
      ? `event:${item.start}`
      : `thread:${threadById.get(item.id) ?? item.id}`

    const existing = byKey.get(key)
    if (existing) {
      if (!existing.end && item.end) existing.end = item.end
      continue
    }

    byKey.set(key, item)
    result.push(item)
  }

  return result
}

module.exports = {
  extractGmailItems,
  dedupeItems,
  parseAgentResponse,
  RESPONSE_SCHEMA,
  DEFAULT_MODEL,
  GmailAgentError,
}
