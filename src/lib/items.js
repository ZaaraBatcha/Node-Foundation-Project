const MS_PER_DAY = 24 * 60 * 60 * 1000

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/**
 * Sort items so the soonest due date comes first.
 * Items with no due date always go last, then ties break alphabetically
 * so the order is stable between refreshes.
 */
export function sortByDue(items) {
  return [...items].sort((a, b) => {
    const aTime = a.due ? new Date(a.due).getTime() : Infinity
    const bTime = b.due ? new Date(b.due).getTime() : Infinity

    if (aTime === bTime) return a.title.localeCompare(b.title)
    return aTime - bTime
  })
}

/**
 * Turn an ISO due date into short display text plus a tone used for colour.
 * `now` is injectable so this stays easy to test with fixed dates.
 */
export function formatDue(due, now = new Date()) {
  if (!due) return { text: 'No date', tone: 'none' }

  const target = new Date(due)
  if (Number.isNaN(target.getTime())) return { text: 'No date', tone: 'none' }

  const days = Math.round((startOfDay(target) - startOfDay(now)) / MS_PER_DAY)

  const sameYear = target.getFullYear() === now.getFullYear()
  const dateText = target.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })

  if (days < 0) {
    const n = Math.abs(days)
    return {
      text: `Overdue ${n} day${n === 1 ? '' : 's'} · ${dateText}`,
      tone: 'overdue',
    }
  }

  if (days === 0) return { text: `Due today · ${dateText}`, tone: 'today' }
  if (days === 1) return { text: `Due tomorrow · ${dateText}`, tone: 'soon' }
  if (days <= 7) return { text: `Due in ${days} days · ${dateText}`, tone: 'soon' }

  return { text: `Due ${dateText}`, tone: 'later' }
}

/** Human label for the source field. */
export function sourceLabel(source) {
  if (source === 'notion') return 'Notion'
  if (source === 'gmail') return 'Gmail'
  return source
}
