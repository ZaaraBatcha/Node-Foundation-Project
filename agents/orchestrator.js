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
const { withDeadline } = require('./deadline')
const { REQUEST_TIMEOUT_MS, MIN_MODEL_TIME_MS } = require('./limits')
const { applyRules } = require('./orchestrator/rules')
const { localISODate, daysBetween, whenOf, computeWorkload } = require('./orchestrator/dates')

const DEFAULT_MODEL = 'gemini-3.5-flash-lite'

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
 * Label every item, using the model and falling back to the fixed rules.
 *
 * The fallback exists for the same reason the source agents fall back to their raw
 * rows: a failed model must not leave the widget unlabelled. Anything the contract
 * rejects — invented ids, unknown labels, missing rows — is treated as a failure.
 *
 * @param {Array<object>} items merged items from both sources
 * @param {{ apiKey?: string, model?: string, today?: string, noFallback?: boolean, timeoutMs?: number }} [options]
 *   `timeoutMs` is the time left in the refresh budget; it caps the request and disables retries.
 *   `noFallback` makes the model's own output measurable (used by the scorer).
 * @returns {Promise<{items: Array<object>, used: 'model'|'rules'}>}
 */
async function labelItems(items, options = {}) {
  if (!Array.isArray(items)) throw new OrchestratorError('labelItems: items must be an array')
  if (items.length === 0) return { items: [], used: 'model' }

  const input = buildInput(items, options.today)

  // The refresh has a budget. If the sources used most of it, waiting on the model
  // would blow the budget for a result the rules can give immediately.
  if (options.timeoutMs !== undefined && options.timeoutMs < MIN_MODEL_TIME_MS) {
    console.warn('[orchestrator] No time left for the model — using fixed rules')
    return { ...applyRules(items, input.today), used: 'rules' }
  }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY
  if (!apiKey) throw new OrchestratorError('Missing GEMINI_API_KEY — add it to .env (see .env.example)')

  const model = options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_MODEL

  // The API refuses a client deadline under 10s, so the client always asks for 10s.
  // The refresh budget is enforced by withDeadline below, which can give up sooner.
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS } })

  let response
  try {
    const request = withRetry(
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
        // With a deadline there is no room for a second attempt: falling back to the
        // rules is faster and just as accurate.
        delays: options.timeoutMs === undefined ? undefined : [],
        onRetry: (attempt, error) =>
          console.warn(`[orchestrator] Gemini unavailable (attempt ${attempt}), retrying: ${String(error.message).slice(0, 70)}`),
      },
    )

    response =
      options.timeoutMs === undefined
        ? await request
        : await withDeadline(request, options.timeoutMs, 'Labelling')
  } catch (error) {
    if (options.noFallback) {
      throw new OrchestratorError(`Gemini request failed: ${error?.message ?? error}`, { cause: error })
    }
    console.warn(`[orchestrator] Falling back to fixed rules — ${error?.message ?? error}`)
    return { ...applyRules(items, input.today), used: 'rules' }
  }

  try {
    const labels = validateLabels(parseLabelResponse(response.text), items)
    return { items: applyLabels(items, labels), used: 'model' }
  } catch (error) {
    if (options.noFallback) throw error
    console.warn(`[orchestrator] Falling back to fixed rules — ${error.message}`)
    return { ...applyRules(items, input.today), used: 'rules' }
  }
}

module.exports = {
  labelItems,
  buildInput,
  computeWorkload,
  localISODate,
  daysBetween,
  DEFAULT_MODEL,
}
