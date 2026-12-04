// Checks the orchestrator's answer against the contract.
//
// The schema (schema.js) already guarantees the *shape*: three fields, one of three
// labels. This file checks the things a schema cannot express — that the model
// didn't invent an item, and didn't quietly leave one out.
//
const { LABELS } = require('./schema')

class OrchestratorError extends Error {
  constructor(message) {
    super(message)
    this.name = 'OrchestratorError'
  }
}

/** Parses the raw text Gemini returned. */
function parseLabelResponse(text) {
  const raw = String(text ?? '').trim()
  if (!raw) throw new OrchestratorError('The orchestrator returned an empty response')

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new OrchestratorError(
      `The orchestrator did not return valid JSON. First 200 chars: ${raw.slice(0, 200)}`,
    )
  }

  if (!parsed || !Array.isArray(parsed.items)) {
    throw new OrchestratorError('The orchestrator response is missing an "items" array')
  }

  return parsed
}

/**
 * Validates a parsed response against the items that were sent.
 *
 * @param {{items: Array<{id: string, label: string, reason: string}>}} parsed
 * @param {Array<{id: string}>} inputItems
 * @returns {Array<{id: string, label: string, reason: string}>} in input order
 */
function validateLabels(parsed, inputItems) {
  if (!Array.isArray(inputItems)) throw new OrchestratorError('validateLabels: items must be an array')
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new OrchestratorError('The orchestrator response is missing an "items" array')
  }

  const inputIds = new Set(inputItems.map((item) => item.id))
  const labelled = new Map()

  parsed.items.forEach((item, index) => {
    if (typeof item?.id !== 'string' || !item.id) {
      throw new OrchestratorError(`Row ${index} has no id`)
    }
    if (!inputIds.has(item.id)) {
      // Inventing an item is worse than dropping one: it would appear in the
      // widget as something that does not exist.
      throw new OrchestratorError(`Row ${index} refers to an item that was never sent: ${item.id}`)
    }
    if (!LABELS.includes(item.label)) {
      throw new OrchestratorError(`Row ${index} has an unknown label: ${JSON.stringify(item.label)}`)
    }
    if (typeof item.reason !== 'string' || !item.reason.trim()) {
      throw new OrchestratorError(`Row ${index} has no reason`)
    }

    // Duplicate rows are noise, not a failure: the first one wins.
    if (labelled.has(item.id)) return

    labelled.set(item.id, { id: item.id, label: item.label, reason: item.reason.trim() })
  })

  const missing = inputItems.filter((item) => !labelled.has(item.id))
  if (missing.length > 0) {
    // A partial list is harder to trust than an obviously broken one, and the
    // fixed rules can label everything instead.
    throw new OrchestratorError(
      `The orchestrator labelled ${labelled.size} of ${inputItems.length} items; ` +
        `missing: ${missing.slice(0, 3).map((item) => item.id).join(', ')}${missing.length > 3 ? '…' : ''}`,
    )
  }

  return inputItems.map((item) => labelled.get(item.id))
}

/** Attaches labels to the items the widget will render. */
function applyLabels(items, labels) {
  const byId = new Map(labels.map((entry) => [entry.id, entry]))

  return items.map((item) => {
    const entry = byId.get(item.id)
    return entry ? { ...item, label: entry.label, reason: entry.reason } : item
  })
}

module.exports = { validateLabels, parseLabelResponse, applyLabels, OrchestratorError }
