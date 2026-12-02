// Turns whatever went wrong into a small, fixed set of kinds.
//
// The widget shows different wording per kind, so the classification has to
// happen once, in the main process, rather than in three different places.
//
const KIND = {
  OFFLINE: 'offline',
  AUTH: 'auth',
  NOT_SHARED: 'not_shared',
  UNKNOWN: 'unknown',
}

// Node's network errors, and what fetch throws when it cannot connect at all.
const NETWORK_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
])

/**
 * @param {unknown} error  anything thrown by the Notion client or fetch
 * @returns {'offline'|'auth'|'not_shared'|'unknown'}
 */
function classifyError(error) {
  const notionCode = error?.code

  // Notion's own error codes.
  if (notionCode === 'unauthorized') return KIND.AUTH

  // restricted_resource = connection lacks capability; object_not_found = the
  // database was never shared with the connection (or the ID is wrong).
  if (notionCode === 'restricted_resource' || notionCode === 'object_not_found') {
    return KIND.NOT_SHARED
  }

  // Network failures never reach Notion, so they carry no Notion code.
  const networkCode = error?.cause?.code ?? error?.code
  if (NETWORK_CODES.has(networkCode)) return KIND.OFFLINE

  if (error instanceof TypeError && /fetch failed/i.test(error.message ?? '')) {
    return KIND.OFFLINE
  }

  return KIND.UNKNOWN
}

module.exports = { classifyError, KIND }
