// Date arithmetic shared by the orchestrator and the fixed rules.
//
// Kept separate from orchestrator.js so the rules can be imported without pulling
// in the Gemini SDK.
//
const MS_PER_DAY = 24 * 60 * 60 * 1000

const pad = (n) => String(n).padStart(2, '0')

/** Local date as YYYY-MM-DD — `toISOString()` would use UTC and shift the day. */
function localISODate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Whole days from `fromISO` to `toISO`, both YYYY-MM-DD. UTC avoids DST drift. */
function daysBetween(fromISO, toISO) {
  const from = Date.parse(`${fromISO}T00:00:00Z`)
  const to = Date.parse(`${toISO}T00:00:00Z`)
  return Math.round((to - from) / MS_PER_DAY)
}

/** The date an item is judged by: an event's start, otherwise its due date. */
const whenOf = (item) => (item.start || item.due || '').slice(0, 10)

/**
 * Counted in code, not by the model — arithmetic is not a model's job.
 * Overdue items are not "due within 48h"; they are already late.
 */
function computeWorkload(items, today = localISODate()) {
  let dueWithin48h = 0
  let dueWithin7d = 0

  for (const item of items) {
    const when = whenOf(item)
    if (!when) continue

    const days = daysBetween(today, when)
    if (days < 0) continue
    if (days <= 2) dueWithin48h += 1
    if (days <= 7) dueWithin7d += 1
  }

  return { dueWithin48h, dueWithin7d }
}

module.exports = { localISODate, daysBetween, whenOf, computeWorkload, MS_PER_DAY }
