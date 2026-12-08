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
const {
  SOURCE_BUDGET_MS,
  REFRESH_BUDGET_MS,
  MODEL_BUDGET_MS,
  GMAIL_MODEL_BUDGET_MS,
} = require('../agents/limits')
const { withDeadline } = require('../agents/deadline')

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
 * A page checkbox as an item, without the model. Titles are rawer (the model splits
 * "task — detail, due Friday" into fields) but the row is real and its checked state
 * is what decides "handled".
 */
function fromPageBlock(block) {
  return {
    id: block.id,
    title: block.text,
    due: EMPTY,
    start: EMPTY,
    end: EMPTY,
    status: block.checked ? 'done' : 'not started',
    module: EMPTY,
    source: 'notion-page',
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
    ;({ items } = await withDeadline(extractNotionItems(tasks), MODEL_BUDGET_MS, 'Notion agent'))
  } catch (error) {
    // The rows were read successfully; only tidying them failed. Missing dates are a
    // smaller problem than a list with no Notion tasks at all.
    const message = error?.message ?? String(error)
    if (/Missing GEMINI_API_KEY/i.test(message)) {
      throw new TaskLoadError('unknown', message, { cause: error })
    }
    console.warn(`[tasks] Notion: model unavailable (${message.slice(0, 60)}) — using rows as read`)
    return tasks.map(fromSource)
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
    return await withDeadline(extractPageItems(blocks), MODEL_BUDGET_MS, 'Capture agent')
  } catch (error) {
    const message = error?.message ?? String(error)
    if (/Missing GEMINI_API_KEY/i.test(message)) {
      throw new TaskLoadError('unknown', message, { cause: error })
    }
    console.warn(`[tasks] Capture page: model unavailable (${message.slice(0, 60)}) — using blocks as read`)
    return blocks.map(fromPageBlock)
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
//
// Classifying the same emails on every refresh was the reason Gmail was the slowest
// source: the agent takes 2–8s and one 503 retry can double it. Emails are immutable,
// so a judgement is reused for the rest of the day — the day matters because the agent
// turns "Friday" into a date, and that answer changes tomorrow.
const gmailLabelCache = new Map() // email id -> { day, item }

/** Local calendar day, so the cache rolls over at midnight rather than UTC. */
function dayKey(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}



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

  const today = dayKey()

  // Drop yesterday's judgements; their dates are no longer valid.
  for (const [id, entry] of gmailLabelCache) {
    if (entry.day !== today) gmailLabelCache.delete(id)
  }

  const known = new Map() // id -> item | null (null = agent said "not actionable")
  const fresh = []

  for (const email of emails) {
    const entry = gmailLabelCache.get(email.id)
    if (entry && entry.day === today) known.set(email.id, entry.item)
    else fresh.push(email)
  }

  console.log(`[tasks] Gmail: ${fresh.length} new, ${known.size} already judged today`)

  // Only new emails go to the model. No new mail means no model call at all.
  if (fresh.length > 0) {
    try {
      const { items } = await withDeadline(
        extractGmailItems(fresh),
        GMAIL_MODEL_BUDGET_MS,
        'Gmail agent',
      )

      const checked = verifyGmailOutput(fresh, items)
      if (checked.used === 'source') {
        console.warn(`[tasks] Gmail: discarding agent output — ${checked.reason}`)
      } else {
        const byId = new Map(items.map((item) => [item.id, item]))
        for (const email of fresh) {
          const item = byId.get(email.id) ?? null
          known.set(email.id, item)
          gmailLabelCache.set(email.id, { day: today, item })
        }
      }
    } catch (error) {
      // The agent failed, but emails judged earlier today are still valid. Showing
      // those is better than dropping Gmail for the whole refresh.
      if (known.size === 0) {
        const message = error?.message ?? String(error)
        const kind = error?.kind === 'timeout' ? 'ai_busy' : agentFailureKind(error)
        throw new TaskLoadError(kind, message, { cause: error })
      }
      console.warn(
        `[tasks] Gmail: ${fresh.length} new email(s) unclassified — ${error?.message ?? error}`,
      )
    }
  }

  // Source order, so the list does not reshuffle between refreshes.
  return emails.map((email) => known.get(email.id)).filter(Boolean)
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
 * Read every source concurrently inside one budget, then label.
 *
 * Each result is independent, so the widget can show the Notion list even when
 * Gmail is signed out, and vice versa. A source that misses its share of the budget
 * is reported as timed out instead of holding the whole refresh open.
 *
 * @returns {Promise<{notion: {ok: boolean, items?: Array<object>, kind?: string, error?: string}, gmail: {ok: boolean, items?: Array<object>, kind?: string, error?: string}}>}
 */
async function getAllTasks() {
  const startedAt = Date.now()
  const sourceDeadline = startedAt + SOURCE_BUDGET_MS

  const jobs = [
    ['notion', 'Notion', getNotionItems],
    ['gmail', 'Gmail', getGmailItems],
    ['page', 'Notion page', getPageItems],
    ['calendar', 'Calendar', getCalendarItems],
  ]

  const timings = new Map()

  const promises = jobs.map(([, label, read]) => {
    const sourceStarted = Date.now()
    return withDeadline(read(), sourceDeadline - Date.now(), label).then(
      (value) => {
        timings.set(label, { ms: Date.now() - sourceStarted, ok: true })
        return value
      },
      (error) => {
        timings.set(label, { ms: Date.now() - sourceStarted, ok: false })
        throw error
      },
    )
  })

  const settled = await Promise.allSettled(promises)

  const result = {}
  jobs.forEach(([key, label], index) => {
    result[key] = settle(settled[index], label)
    const timing = timings.get(label)
    const state = timing?.ok ? 'ok' : 'failed'
    console.log(`[refresh] ${label} ${state} in ${((timing?.ms ?? 0) / 1000).toFixed(1)}s`)
  })

  // Whatever is left goes to labelling; if that is too little, the rules answer.
  const remaining = Math.max(0, REFRESH_BUDGET_MS - (Date.now() - startedAt))
  await labelEverything(result, { timeoutMs: remaining })

  console.log(`[refresh] done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`)

  return result
}

/**
 * Label the merged list once — the orchestrator needs to see both sources to judge
 * the workload — then write the labels back onto each source's items by id.
 *
 * Failures are logged, not thrown: unlabelled rows still render (with the empty
 * slot), which is better than losing the whole list because the model was down.
 */
async function labelEverything(result, options = {}) {
  const items = collectItems(result)
  if (items.length === 0) return

  try {
    const { items: labelled, used } = await labelItems(items, { timeoutMs: options.timeoutMs })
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
  withDeadline,
  fromPageBlock,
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
