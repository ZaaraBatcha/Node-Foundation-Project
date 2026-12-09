// Filtering for dismissed items. Pure, so the rule can be tested without React:
// a hidden item must not count anywhere — not in a column, not in the tab count,
// and not in the urgent count that decides the weather.
//
// @param {Array<{id: string}>} items
// @param {Array<{id: string}>} dismissed
// @returns {Array<object>} items with the dismissed ones removed, order preserved
export function withoutDismissed(items = [], dismissed = []) {
  if (dismissed.length === 0) return items

  const hidden = new Set(dismissed.map((entry) => entry.id))
  return items.filter((item) => !hidden.has(item.id))
}

/** How many of these items are currently hidden. */
export function dismissedCount(items = [], dismissed = []) {
  if (dismissed.length === 0) return 0

  const hidden = new Set(dismissed.map((entry) => entry.id))
  return items.filter((item) => hidden.has(item.id)).length
}

/**
 * Deleted items re-enter the list as handled rows. The title and source are stored
 * with the dismissal precisely so these rows can be drawn (and restored) without the
 * original item still existing anywhere.
 *
 * @param {Array<{id: string, title?: string, source?: string}>} dismissed
 * @returns {Array<object>} items shaped like any other row
 */
export function asHandledRows(dismissed = []) {
  return dismissed.map((entry) => ({
    id: entry.id,
    title: entry.title || 'Untitled',
    source: entry.source || 'gmail',
    label: 'handled',
    reason: 'Deleted from briefing.',
    deleted: true,
    due: '',
    start: '',
    end: '',
    status: 'done',
    module: '',
  }))
}
