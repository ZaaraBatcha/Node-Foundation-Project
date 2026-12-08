// Fail a promise that is taking too long.
//
// The model client cannot be asked for less than 10 seconds (the API rejects a
// shorter deadline), and the refresh must finish in 10 — so the budget is enforced
// here, around the call, instead of by the SDK.
//
class DeadlineError extends Error {
  constructor(message) {
    super(message)
    this.name = 'DeadlineError'
    // Same shape as TaskLoadError so the widget can explain it without importing it.
    this.kind = 'timeout'
  }
}

/**
 * Resolve or fail within `ms`. The underlying promise keeps running (the client owns
 * the socket and will give up on its own); what matters is that nothing waits for it.
 *
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string} [label] what is being waited for, used in the message
 * @returns {Promise<T>}
 * @template T
 */
function withDeadline(promise, ms, label = 'Request') {
  if (ms <= 0) {
    return Promise.reject(new DeadlineError(`${label} was skipped — the refresh budget was spent`))
  }

  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new DeadlineError(`${label} did not answer within ${Math.round(ms / 1000)}s`))
    }, ms)
  })

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

module.exports = { withDeadline, DeadlineError }
