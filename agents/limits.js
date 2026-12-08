// Ceilings for one refresh.
//
// Node's fetch has no default timeout, and a half-open connection can sit for
// minutes. Without a ceiling the widget stays on "Refreshing…" indefinitely and
// the timestamp never advances — which looks like a bug in the widget, not in the
// network.
//
// The numbers are a chain, not three independent guesses:
//
//   0 ───────────── 12s ──────────────── 15s
//   sources answer   labelling runs      refresh must be done
//
// A source that misses its slot is reported as timed out; labelling still gets the
// remaining time, and if that is too little the fixed rules produce labels at once.
//
// The SDK's own timeout is set to 10s because the API refuses anything shorter
// ("Minimum allowed deadline is 10s"). The 10s cap on the *refresh* is therefore
// enforced by `withDeadline` around the calls, not by the client.
//
const REQUEST_TIMEOUT_MS = 10_000 // one HTTP attempt; the API rejects anything shorter
const SOURCE_BUDGET_MS = 12_000 // all four sources must have answered by here
const REFRESH_BUDGET_MS = 15_000 // whole refresh, including labelling

// A source's model call gives up earlier than the source budget, so the rows that
// were already read can still be returned instead of the whole source failing.
const MODEL_BUDGET_MS = 4_000

// Gmail is the expensive one: up to 15 emails with bodies, and one 503 retry can
// double the call. Measured 1.7s for 12 emails, 7.0s for 18 with a retry — 4s was
// guaranteed to expire, which is why Gmail failed on nearly every refresh.
const GMAIL_MODEL_BUDGET_MS = 9_500

// Below this, a model call cannot plausibly finish, so rules are used directly
// instead of starting a request we would abandon.
const MIN_MODEL_TIME_MS = 1_000

module.exports = {
  REQUEST_TIMEOUT_MS,
  SOURCE_BUDGET_MS,
  REFRESH_BUDGET_MS,
  MODEL_BUDGET_MS,
  GMAIL_MODEL_BUDGET_MS,
  MIN_MODEL_TIME_MS,
}
