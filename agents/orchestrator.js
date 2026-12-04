// The orchestrator: every item in, one label and reason out.
//
// The only component that reasons across both sources at once. It owns its prompt,
// its schema and its API call — no shared llm.js wrapper (pinned P2).
//
const { GoogleGenAI } = require('@google/genai')
const { ORCHESTRATOR_PROMPT } = require('./orchestrator/prompt')
const { RESPONSE_SCHEMA } = require('./orchestrator/schema')
const { parseLabelResponse, validateLabels, applyLabels, OrchestratorError } = require('./orchestrator/validate')
const { withRetry } = require('./retry')

const DEFAULT_MODEL = 'gemini-3.5-flash-lite'
const MS_PER_DAY = 24 * 60 * 60 * 1000

const pad = (n) => String(n).padStart(2, '0')

/** Local date as YYYY-MM-DD — `toISOString()` would use UTC and shift the day. */
function localISODate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Whole days from `fromISO` to `toISO`, both YYYY-MM-DD. UTC avoids DST drift. */
function daysBetween(fromISO, toISO) {
  const from = Date.parse(`${fromISO}T00:00:00Z`)
  const to = Date.parse(`${toISO}T00:00:00Z`)
  return Math.round((to - from) / MS_PER_DAY)
}

/** The date an item is judged by: an event's start, otherwise its due date. */
const whenOf = (item) => (item.start || item.due || '').slice(0, 10)

/**
 * Counted in code, not by the model — arithmetic is not a model's job.
 * Overdue items are not "due within 48h"; they are already late.
 */
function computeWorkload(items, today = localISODate()) {
  let dueWithin48h = 0
  let dueWithin7d = 0

  for (const item of items) {
    const when = whenOf(item)
    if (!when) continue

    const days = daysBetween(today, when)
    if (days < 0) continue
    if (days <= 2) dueWithin48h += 1
    if (days <= 7) dueWithin7d += 1
  }

  return { dueWithin48h, dueWithin7d }
}

/** The exact payload the prompt describes. */
function buildInput(items, today = localISODate()) {
  return {
    today,
    workload: computeWorkload(items, today),
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      due: item.due ?? '',
      start: item.start ?? '',
      end: item.end ?? '',
      status: item.status ?? '',
      module: item.module ?? '',
      source: item.source,
    })),
  }
}

/**
 * @param {Array<object>} items merged items from both sources
 * @param {{ apiKey?: string, model?: string, today?: string }} [options]
 * @returns {Promise<{items: Array<object>}>} the items, with label and reason attached
 */
async function labelItems(items, options = {}) {
  if (!Array.isArray(items)) throw new OrchestratorError('labelItems: items must be an array')
  if (items.length === 0) return { items: [] }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY
  if (!apiKey) throw new OrchestratorError('Missing GEMINI_API_KEY — add it to .env (see .env.example)')

  const model = options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_MODEL
  const input = buildInput(items, options.today)

  const ai = new GoogleGenAI({ apiKey })

  let response
  try {
    response = await withRetry(
      () =>
        ai.models.generateContent({
          model,
          contents: JSON.stringify(input, null, 2),
          config: {
            systemInstruction: ORCHESTRATOR_PROMPT,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0,
          },
        }),
      {
        onRetry: (attempt, error) =>
          console.warn(`[orchestrator] Gemini unavailable (attempt ${attempt}), retrying: ${String(error.message).slice(0, 70)}`),
      },
    )
  } catch (error) {
    throw new OrchestratorError(`Gemini request failed: ${error?.message ?? error}`, { cause: error })
  }

  const labels = validateLabels(parseLabelResponse(response.text), items)
  return { items: applyLabels(items, labels) }
}

module.exports = {
  labelItems,
  buildInput,
  computeWorkload,
  localISODate,
  daysBetween,
  DEFAULT_MODEL,
}
