// Retry a call that may fail temporarily.
//
// Gemini regularly answers 503 ("model is currently experiencing high demand") and
// then works seconds later. Without this, a single spike empties the widget.
//
// Deliberately narrow: ONLY transient failures are retried. A bad API key, a
// malformed response or a validation error fails immediately — retrying those just
// wastes time and hides the real problem.
//
const ATTEMPT_DELAYS_MS = [500, 2000] // two retries by default: 3 attempts total
const MAX_ATTEMPTS = ATTEMPT_DELAYS_MS.length + 1

// Matched against the error message. Gemini embeds its status in the message, e.g.
// `{"error":{"code":503,"status":"UNAVAILABLE"}}`.
const TRANSIENT = /503|429|UNAVAILABLE|overloaded|deadline exceeded|fetch failed|ETIMEDOUT|ECONNRESET|EAI_AGAIN/i

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function isTransient(error) {
  return TRANSIENT.test(String(error?.message ?? ''))
}

/**
 * @param {() => Promise<T>} fn
 * @param {{ delays?: number[], onRetry?: (attempt: number, error: Error) => void }} [options]
 * @returns {Promise<T>}
 * @template T
 */
async function withRetry(fn, options = {}) {
  const delays = options.delays ?? ATTEMPT_DELAYS_MS

  let lastError
  for (let attempt = 1; attempt <= delays.length + 1; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (!isTransient(error) || attempt === delays.length + 1) throw error

      options.onRetry?.(attempt, error)
      await sleep(delays[attempt - 1])
    }
  }

  throw lastError
}

module.exports = { withRetry, isTransient, ATTEMPT_DELAYS_MS, MAX_ATTEMPTS }
