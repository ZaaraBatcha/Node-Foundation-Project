// Removes the same task appearing from two sources.
//
// It is easy to have "mai week 8" in the database *and* on the capture page. Showing
// both looks like a bug; hiding the wrong one loses information. So the rule is
// narrow: identical titles (ignoring case and spacing), keep the one with a date.
//
const normalise = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

const hasDate = (item) => Boolean(item.due || item.start)

/**
 * @param {Array<object>} items in preference order (most trustworthy first)
 * @returns {Array<object>} one item per title, in first-seen order
 */
export function dedupeItems(items) {
  const byKey = new Map()
  const order = []

  for (const item of items) {
    const key = normalise(item.title)
    if (!key) continue

    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, item)
      order.push(key)
      continue
    }

    // A dated copy carries more than an undated one, so it replaces it.
    if (!hasDate(existing) && hasDate(item)) {
      byKey.set(key, item)
    }
  }

  return order.map((key) => byKey.get(key))
}
