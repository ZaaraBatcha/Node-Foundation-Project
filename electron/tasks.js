// Builds the task list the widget displays, per source.
//
// Kept out of main.js so it can be run and tested from plain Node, without
// launching Electron.
//
// Each source is fetched independently: one being down must never empty the other.
// The widget decides how to show a partial result.
//
const { readNotionTasks } = require('../agents/notion/source')
const { extractNotionItems } = require('../agents/notion')
const { classifyError } = require('../agents/notion/errors')
const { readRecentEmails } = require('../agents/gmail/source')
const { extractGmailItems } = require('../agents/gmail')
const { classifyGmailError } = require('../agents/gmail/errors')
const { readChecklistSection } = require('../agents/notion/page-source')
const { extractPageItems } = require('../agents/notion')
const { readCalendarEvents } = require('../agents/notion/calendar-source')
const { labelItems } = require('../agents/orchestrator')

/** A failure the widget can explain, tagged with which kind of failure it is. */
class TaskLoadError extends Error {
  constructor(kind, message, options) {
    super(message, options)
    this.name = 'TaskLoadError'
    this.kind = kind
  }
}

/**
 * A model failure is not the source's failure. Gemini being busy or unreachable
 * gets its own kind so the message does not blame Notion or Gmail.
 */
function agentFailureKind(error) {
  const message = String(error?.message ?? '')

  // Only the "the service is unavailable" cases are worth a retry message. A bad
  // API key or a malformed response is a different problem and stays 'unknown'.
  if (!/gemini request failed/i.test(message)) return 'unknown'

  const transient = /503|UNAVAILABLE|overloaded|deadline|fetch failed|ETIMEDOUT|ECONNRESET/i
  return transient.test(message) ? 'ai_busy' : 'unknown'
}

/** The agent's item shape. Missing values are "" by contract. */
const EMPTY = ''

function fromSource(task) {
  return {
    id: task.id,
    title: task.title ?? EMPTY,
    due: task.due ?? EMPTY,
    start: EMPTY,
    end: EMPTY,
    status: task.status ?? EMPTY,
    module: task.module ?? EMPTY,
    source: 'notion',
  }
}

/**
 * The agent is asked to copy every task across unchanged. When it doesn't, the
 * page should still get correct data — so compare and, on any mismatch, use the
 * rows we already have instead. The reason is logged, never shown as broken UI.
 *
 * @returns {{ items: Array<object>, used: 'agent'|'source', reason?: string }}
 */
function verifyAgentOutput(tasks, items) {
  if (items.length !== tasks.length) {
    return { used: 'source', reason: `agent returned ${items.length} of ${tasks.length} tasks` }
  }

  const byId = new Map(items.map((item) => [item.id, item]))

  for (const task of tasks) {
    const item = byId.get(task.id)
    if (!item) return { used: 'source', reason: `agent dropped task ${task.id}` }
    if (item.title !== (task.title ?? EMPTY)) {
      return { used: 'source', reason: `agent changed the title of ${task.id}` }
    }
  }

  return { used: 'agent', items }
}

/**
 * The Gmail agent is allowed to drop emails, so there are no source rows to fall
 * back on. If it breaks the contract, show no Gmail rows rather than wrong ones.
 */
function verifyGmailOutput(emails, items) {
  const byId = new Map(emails.map((email) => [email.id, email]))

  for (const item of items) {
    const email = byId.get(item.id)
    if (!email) {
      return { used: 'source', reason: `agent returned an unknown email ${item.id}` }
    }
    if (item.title !== email.subject) {
      return { used: 'source', reason: `agent changed the subject of ${item.id}` }
    }
  }

  return { used: 'agent', items }
}

// --- Notion ----------------------------------------------------------------

async function getNotionItems() {
  const token = process.env.NOTION_TOKEN
  const databaseId = process.env.NOTION_DB_ID

  if (!token || !databaseId) {
    throw new TaskLoadError(
      'auth',
      'Notion credentials are missing — check NOTION_TOKEN and NOTION_DB_ID in .env',
    )
  }

  let tasks
  try {
    tasks = await readNotionTasks({ token, databaseId })
  } catch (error) {
    throw new TaskLoadError(classifyError(error), error?.message ?? String(error), { cause: error })
  }

  if (tasks.length === 0) return []

  let items
  try {
    ;({ items } = await extractNotionItems(tasks))
  } catch (error) {
    throw new TaskLoadError(agentFailureKind(error), error?.message ?? String(error), { cause: error })
  }

  const checked = verifyAgentOutput(tasks, items)
  if (checked.used === 'source') {
    console.warn(`[tasks] Notion: falling back to source rows — ${checked.reason}`)
    return tasks.map(fromSource)
  }

  return checked.items
}

// --- Notion page (quick capture) -------------------------------------------
//
// Optional: with no NOTION_PAGE_ID configured the source simply contributes nothing,
// rather than reporting an error on every refresh.

async function getPageItems() {
  const token = process.env.NOTION_TOKEN
  const pageId = process.env.NOTION_PAGE_ID

  if (!token || !pageId) return []

  let blocks
  try {
    blocks = await readChecklistSection({ token, pageId })
  } catch (error) {
    throw new TaskLoadError(classifyError(error), error?.message ?? String(error), { cause: error })
  }

  if (blocks.length === 0) return []

  try {
    return await extractPageItems(blocks)
  } catch (error) {
    throw new TaskLoadError('unknown', error?.message ?? String(error), { cause: error })
  }
}

// --- Notion calendar --------------------------------------------------------
//
// Typed database, so the mapping is deterministic and no model is involved. Optional:
// with no NOTION_CALENDAR_ID this contributes nothing.

async function getCalendarItems() {
  const token = process.env.NOTION_TOKEN
  const databaseId = process.env.NOTION_CALENDAR_ID

  if (!token || !databaseId) return []

  try {
    return await readCalendarEvents({ token, databaseId })
  } catch (error) {
    throw new TaskLoadError(classifyError(error), error?.message ?? String(error), { cause: error })
  }
}

// --- Gmail -----------------------------------------------------------------

async function getGmailItems() {
  let emails
  try {
    emails = await readRecentEmails()
  } catch (error) {
    throw new TaskLoadError(classifyGmailError(error), error?.message ?? String(error), {
      cause: error,
    })
  }

  if (emails.length === 0) return []

  let items
  try {
    ;({ items } = await extractGmailItems(emails))
  } catch (error) {
    throw new TaskLoadError(agentFailureKind(error), error?.message ?? String(error), { cause: error })
  }

  const checked = verifyGmailOutput(emails, items)
  if (checked.used === 'source') {
    console.warn(`[tasks] Gmail: discarding agent output — ${checked.reason}`)
    return []
  }

  return checked.items
}

// --- Both ------------------------------------------------------------------

/** Every source's items, in one list. One place, so adding a source can't be
 *  forgotten by the cache or the labeller. */
const SOURCE_KEYS = ['notion', 'gmail', 'page', 'calendar']

function collectItems(result) {
  return SOURCE_KEYS.flatMap((key) => result?.[key]?.items ?? [])
}

function settle(result, source) {
  if (result.status === 'fulfilled') return { ok: true, items: result.value }

  const error = result.reason
  const message = error?.message ?? String(error)
  console.error(`[tasks] ${source} failed:`, message)

  return { ok: false, kind: error?.kind ?? 'unknown', error: message }
}

/**
 * Read both sources concurrently. Each result is independent, so the widget can
 * show the Notion list even when Gmail is signed out, and vice versa.
 *
 * @returns {Promise<{notion: {ok: boolean, items?: Array<object>, kind?: string, error?: string}, gmail: {ok: boolean, items?: Array<object>, kind?: string, error?: string}}>}
 */
async function getAllTasks() {
  const [notionResult, gmailResult, pageResult, calendarResult] = await Promise.allSettled([
    getNotionItems(),
    getGmailItems(),
    getPageItems(),
    getCalendarItems(),
  ])

  const result = {
    notion: settle(notionResult, 'Notion'),
    gmail: settle(gmailResult, 'Gmail'),
    page: settle(pageResult, 'Notion page'),
    calendar: settle(calendarResult, 'Calendar'),
  }

  await labelEverything(result)

  return result
}

/**
 * Label the merged list once — the orchestrator needs to see both sources to judge
 * the workload — then write the labels back onto each source's items by id.
 *
 * Failures are logged, not thrown: unlabelled rows still render (with the empty
 * slot), which is better than losing the whole list because the model was down.
 */
async function labelEverything(result) {
  const items = collectItems(result)
  if (items.length === 0) return

  try {
    const { items: labelled, used } = await labelItems(items)
    const byId = new Map(labelled.map((item) => [item.id, item]))

    for (const source of [result.notion, result.gmail, result.page, result.calendar]) {
      for (const item of source.items ?? []) {
        const label = byId.get(item.id)
        if (!label) continue
        item.label = label.label
        item.reason = label.reason
      }
    }

    result.labelsUsed = used
  } catch (error) {
    console.error('[tasks] Could not label items:', error?.message ?? error)
  }
}

module.exports = {
  getAllTasks,
  getPageItems,
  getCalendarItems,
  collectItems,
  SOURCE_KEYS,
  labelEverything,
  getNotionItems,
  getGmailItems,
  verifyAgentOutput,
  verifyGmailOutput,
  fromSource,
  TaskLoadError,
}
