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
