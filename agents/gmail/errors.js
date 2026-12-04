// Turns a Gmail/Google API failure into one of a small set of kinds.
//
// Gmail fails differently from Notion: the token can be revoked, the scope can be
// missing, and the per-user quota is easy to hit. "Something went wrong" is not an
// acceptable answer for any of those — they need different fixes.
//
const { classifyError } = require('../notion/errors')

const KIND = {
  SIGNED_OUT: 'signed_out',
  SCOPE_MISSING: 'scope_missing',
  RATE_LIMITED: 'rate_limited',
  OFFLINE: 'offline',
  UNKNOWN: 'unknown',
}

/** Google nests its reason inside response.data.error.errors[0].reason */
function googleReason(error) {
  return error?.response?.data?.error?.errors?.[0]?.reason
}

/**
 * @param {unknown} error anything thrown by googleapis or the OAuth client
 * @returns {'signed_out'|'scope_missing'|'rate_limited'|'offline'|'unknown'}
 */
function classifyGmailError(error) {
  const message = String(error?.message ?? '')
  const status = error?.response?.status
  const body = error?.response?.data?.error
  const reason = googleReason(error)

  // No token at all, or the refresh token was revoked / expired.
  if (/no saved gmail tokens/i.test(message)) return KIND.SIGNED_OUT
  if (body === 'invalid_grant' || /invalid_grant/i.test(message)) return KIND.SIGNED_OUT
  if (status === 401) return KIND.SIGNED_OUT

  // Quota and throttling. Checked before the generic 403 below, because both
  // arrive as 403 from Gmail and only the reason tells them apart.
  if (
    status === 429 ||
    reason === 'rateLimitExceeded' ||
    reason === 'userRateLimitExceeded' ||
    reason === 'dailyLimitExceeded'
  ) {
    return KIND.RATE_LIMITED
  }

  // The app is authenticated but was never granted the Gmail scope.
  if (
    reason === 'insufficientPermissions' ||
    body === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
    /insufficient.*(scope|permission)/i.test(message)
  ) {
    return KIND.SCOPE_MISSING
  }

  if (status === 403) return KIND.SCOPE_MISSING

  // Network failures never reach Google, so they carry no Google code.
  if (classifyError(error) === 'offline') return KIND.OFFLINE

  return KIND.UNKNOWN
}

module.exports = { classifyGmailError, KIND }
