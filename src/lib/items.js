const MS_PER_DAY = 24 * 60 * 60 * 1000

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

const isSameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** The date a row is ordered by: an event's start, or a task's due date. */
function whenOf(item) {
  return item.start || item.due || null
}

/**
 * Sort items so the soonest date comes first, whatever kind they are.
 * Events sort by start, tasks by due date. Items with neither go last, then ties
 * break alphabetically so the order is stable between refreshes.
 */
export function sortItems(items) {
  return [...items].sort((a, b) => {
    const aWhen = whenOf(a)
    const bWhen = whenOf(b)
    const aTime = aWhen ? new Date(aWhen).getTime() : Infinity
    const bTime = bWhen ? new Date(bWhen).getTime() : Infinity

    if (aTime === bTime) return a.title.localeCompare(b.title)
    return aTime - bTime
  })
}

/** Kept for existing callers; the name is historical. */
export const sortByDue = sortItems

/** "Dec 4", or "Jan 12, 2027" when the year differs from now. */
function dateText(date, now) {
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

const timeOf = (date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

/**
 * Turn an ISO due date into short display text plus a tone used for colour.
 * `now` is injectable so this stays easy to test with fixed dates.
 */
export function formatDue(due, now = new Date()) {
  if (!due) return { text: 'No date', tone: 'none' }

  const target = new Date(due)
  if (Number.isNaN(target.getTime())) return { text: 'No date', tone: 'none' }

  const days = Math.round((startOfDay(target) - startOfDay(now)) / MS_PER_DAY)

  const day = dateText(target, now)

  if (days < 0) {
    const n = Math.abs(days)
    return {
      text: `Overdue ${n} day${n === 1 ? '' : 's'} · ${day}`,
      tone: 'overdue',
    }
  }

  if (days === 0) return { text: `Due today · ${day}`, tone: 'today' }
  if (days === 1) return { text: `Due tomorrow · ${day}`, tone: 'soon' }
  if (days <= 7) return { text: `Due in ${days} days · ${day}`, tone: 'soon' }

  return { text: `Due ${day}`, tone: 'later' }
}

/**
 * An event shows a time range, not a deadline — "Today · 18:00–19:30".
 * A finished event is never "overdue": that word only makes sense for a task.
 */
export function formatEvent(start, end, now = new Date()) {
  if (!start) return { text: 'No date', tone: 'none' }

  const from = new Date(start)
  if (Number.isNaN(from.getTime())) return { text: 'No date', tone: 'none' }

  const to = end ? new Date(end) : null
  const validTo = to && !Number.isNaN(to.getTime()) ? to : null

  const days = Math.round((startOfDay(from) - startOfDay(now)) / MS_PER_DAY)
  const tone = days < 0 ? 'none' : days === 0 ? 'today' : days <= 7 ? 'soon' : 'later'

  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dateText(from, now)

  const allDay = !validTo && from.getHours() === 0 && from.getMinutes() === 0

  let text
  if (allDay) {
    // A date with no time (T00:00 convention) — showing "00:00" would be noise.
    text = day
  } else if (!validTo) {
    text = `${day} · ${timeOf(from)}`
  } else if (isSameDay(from, validTo)) {
    text = `${day} · ${timeOf(from)}–${timeOf(validTo)}`
  } else {
    // Multi-day event (a hackathon, say): the leading day label would repeat the
    // start date, so both dates are spelled out instead.
    const bothAllDay =
      from.getHours() === 0 && from.getMinutes() === 0 && validTo.getHours() === 0 && validTo.getMinutes() === 0

    text = bothAllDay
      ? `${dateText(from, now)} → ${dateText(validTo, now)}`
      : `${dateText(from, now)} ${timeOf(from)} → ${dateText(validTo, now)} ${timeOf(validTo)}`
  }

  return { text, tone }
}

/** Display text for any row: events use start/end, tasks use due. */
export function formatWhen(item, now = new Date()) {
  if (item.start) return formatEvent(item.start, item.end, now)
  return formatDue(item.due, now)
}

/** Human label for the source field. */
export function sourceLabel(source) {
  if (source === 'notion') return 'Notion'
  if (source === 'notion-page') return 'Dashboard'
  if (source === 'calendar') return 'Calendar'
  if (source === 'gmail') return 'Gmail'
  return source
}
