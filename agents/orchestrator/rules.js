// Fixed rules: the same labelling policy as the prompt, in plain code.
//
// Used when Gemini fails, returns an invalid response, or omits items — the same
// reason the source agents fall back to their raw rows. Deterministic, so it is
// testable in a way a prompt is not.
//
// The thresholds live here and nowhere else.
//
const { daysBetween, computeWorkload, localISODate, whenOf } = require('./dates')
const { applyLabels } = require('./validate')

const URGENT_WINDOW_DAYS = 2 // "due within 48 hours"
const WEEK_WINDOW_DAYS = 7
const BUSY_THRESHOLD = 5 // 5+ due within 48 h makes the week urgent

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * One label and reason per item, in the same shape the orchestrator returns.
 *
 * @param {Array<object>} items
 * @param {string} [today] YYYY-MM-DD
 * @returns {Array<{id: string, label: string, reason: string}>}
 */
function labelByRules(items, today = localISODate()) {
  const { dueWithin48h } = computeWorkload(items, today)
  const busy = dueWithin48h >= BUSY_THRESHOLD

  return items.map((item) => {
    const done = (item.status ?? '').toLowerCase() === 'done'

    // Status wins over dates: a finished task is not urgent, however late.
    if (done) {
      const where = item.source === 'notion' ? ' in Notion' : ''
      return { id: item.id, label: 'handled', reason: `Marked done${where}.` }
    }

    const when = whenOf(item)
    if (!when) {
      const reply = (item.status ?? '').toLowerCase() === 'needs reply'
      return {
        id: item.id,
        label: 'needs attention',
        reason: reply ? 'Asks for a reply; no date set.' : 'No deadline set.',
      }
    }

    const days = daysBetween(today, when)
    const isEvent = Boolean(item.start)

    if (days < 0) {
      return { id: item.id, label: 'urgent', reason: `Overdue by ${plural(Math.abs(days), 'day')}.` }
    }

    if (days === 0) {
      return { id: item.id, label: 'urgent', reason: isEvent ? 'Starts today.' : 'Due today.' }
    }

    if (days <= URGENT_WINDOW_DAYS) {
      return { id: item.id, label: 'urgent', reason: `Due in ${plural(days, 'day')}.` }
    }

    if (days <= WEEK_WINDOW_DAYS) {
      const reason = busy
        ? `Due in ${plural(days, 'day')}, and ${dueWithin48h} things are due within 2 days.`
        : `Due in ${plural(days, 'day')}.`
      return { id: item.id, label: busy ? 'urgent' : 'needs attention', reason }
    }

    return { id: item.id, label: 'needs attention', reason: `Due in ${plural(days, 'day')}.` }
  })
}

/** Items with label and reason attached — same shape as the model path. */
function applyRules(items, today = localISODate()) {
  return { items: applyLabels(items, labelByRules(items, today)) }
}

module.exports = {
  labelByRules,
  applyRules,
  URGENT_WINDOW_DAYS,
  WEEK_WINDOW_DAYS,
  BUSY_THRESHOLD,
}
