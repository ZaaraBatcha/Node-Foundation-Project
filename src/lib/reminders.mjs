// Presentation helpers for reminders. Pure, so they can be tested from plain Node.

const DAY_MS = 24 * 60 * 60 * 1000

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

/**
 * "today" / "yesterday" / "3 days ago" — relative to calendar days, not hours, so a
 * reminder added at 23:50 reads "yesterday" at 00:10 rather than "today".
 *
 * @param {string} createdAt ISO timestamp
 * @param {Date} [now]
 */
export function reminderAge(createdAt, now = new Date()) {
  const then = new Date(createdAt)
  if (Number.isNaN(then.getTime())) return ''

  const days = Math.round((startOfDay(now) - startOfDay(then)) / DAY_MS)

  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 30) {
    const weeks = Math.floor(days / 7)
    return `${weeks} week${weeks === 1 ? '' : 's'} ago`
  }

  const months = Math.floor(days / 30)
  return `${months} month${months === 1 ? '' : 's'} ago`
}

/**
 * Open reminders first, newest first; finished ones sink to the bottom.
 * @param {Array<{done?: boolean, createdAt: string}>} reminders
 */
export function sortReminders(reminders = []) {
  return [...reminders].sort((a, b) => {
    const done = Number(Boolean(a.done)) - Number(Boolean(b.done))
    if (done !== 0) return done
    return String(b.createdAt).localeCompare(String(a.createdAt))
  })
}
