// The Notion agent: raw Notion tasks in, clean structured JSON out.
//
// Per the mentor's guidance there is no shared llm.js wrapper — each agent talks
// to the Gemini API directly. This file owns its prompt, its schema and its call.
//
const { GoogleGenAI, Type } = require('@google/genai')
const { NOTION_AGENT_PROMPT } = require('./notion/prompt')
const { withRetry } = require('./retry')

// Gemini 3.5 Flash Lite is what Google currently points new keys at for this kind
// of work — fast, cheap and on the free tier. Override with GEMINI_MODEL to try
// another model without touching code.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'

/** The exact shape we require back. Enforced by the API, not just requested. */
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
          status: { type: Type.STRING },
          module: { type: Type.STRING },
          source: { type: Type.STRING },
        },
        required: ['id', 'title', 'due', 'status', 'module', 'source'],
        propertyOrdering: ['id', 'title', 'due', 'status', 'module', 'source'],
      },
    },
  },
  required: ['items'],
  propertyOrdering: ['items'],
}

class NotionAgentError extends Error {
  constructor(message, options) {
    super(message, options)
    this.name = 'NotionAgentError'
  }
}

/**
 * Ask the model to turn raw Notion tasks into the agreed JSON.
 *
 * @param {Array<object>} tasks  flat tasks from agents/notion/source.js
 * @param {{ apiKey?: string, model?: string }} [options]
 * @returns {Promise<{ items: Array<{id: string, title: string, due: string, status: string, module: string, source: string}> }>}
 */
async function extractNotionItems(tasks, options = {}) {
  if (!Array.isArray(tasks)) throw new NotionAgentError('extractNotionItems: tasks must be an array')
  if (tasks.length === 0) return { items: [] }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new NotionAgentError('Missing GEMINI_API_KEY — add it to .env (see .env.example)')
  }

  const model = options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_MODEL
  const ai = new GoogleGenAI({ apiKey })

  let response
  try {
    response = await withRetry(
      () =>
        ai.models.generateContent({
          model,
          contents: JSON.stringify(tasks, null, 2),
          config: {
            systemInstruction: NOTION_AGENT_PROMPT,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0,
          },
        }),
      {
        onRetry: (attempt, error) =>
          console.warn(`[notion] Gemini unavailable (attempt ${attempt}), retrying: ${String(error.message).slice(0, 70)}`),
      },
    )
  } catch (error) {
    throw new NotionAgentError(`Gemini request failed: ${error?.message ?? error}`, { cause: error })
  }

  return parseAgentResponse(response.text)
}

/**
 * Parse and check what the model returned. Even in JSON mode we validate, so a
 * malformed answer becomes a clear error instead of corrupt data in the widget.
 */
function parseAgentResponse(text) {
  const raw = String(text ?? '').trim()

  if (!raw) throw new NotionAgentError('Gemini returned an empty response')

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new NotionAgentError(`Gemini did not return valid JSON. First 200 chars: ${raw.slice(0, 200)}`)
  }

  if (!parsed || !Array.isArray(parsed.items)) {
    throw new NotionAgentError('Gemini response is missing an "items" array')
  }

  const items = parsed.items.map((item, index) => {
    if (typeof item?.title !== 'string') {
      throw new NotionAgentError(`Item ${index} has no title`)
    }

    // Normalise to the agreed contract: strings only, empty string for absent values.
    return {
      id: String(item.id ?? ''),
      title: item.title,
      due: String(item.due ?? ''),
      status: String(item.status ?? ''),
      module: String(item.module ?? ''),
      source: 'notion',
    }
  })

  return { items }
}

module.exports = { extractNotionItems, parseAgentResponse, RESPONSE_SCHEMA, DEFAULT_MODEL, NotionAgentError }
