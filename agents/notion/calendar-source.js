// Reads a Notion database used as a calendar.
//
// Unlike the capture page — which needs an agent because it is prose — this is a
// typed database: Name (title), Date (date), done (checkbox), Tags (multi-select).
// The mapping is deterministic, so no model is involved and nothing can be invented.
//
// Property names are deliberate defaults, not assumptions baked into the shape:
// they can be overridden per call if the database is ever renamed.
//
const { Client } = require('@notionhq/client')

const DEFAULT_PROPERTIES = {
  title: 'Name',
  date: 'Date',
  done: 'done',
  tags: 'Tags',
}

const plainText = (richText = []) => richText.map((part) => part.plain_text).join('')

const dateOf = (value) => (typeof value === 'string' ? value.slice(0, 10) : '')

const isoDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/**
 * The window a calendar entry has to fall in to be worth showing: from today to the
 * end of this week (Sunday). Today on a Sunday means today only; from Monday it means
 * Monday to Sunday. Past entries are never shown — a birthday in July is not a task.
 *
 * @returns {{from: string, to: string}}
 */
function currentWeekWindow(now = new Date()) {
  const from = isoDate(now)
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  sunday.setDate(sunday.getDate() + ((7 - sunday.getDay()) % 7))
  return { from, to: isoDate(sunday) }
}

/** A database id resolves to a data source; a data source id is used as-is. */
async function resolveDataSourceId(notion, id) {
  try {
    const database = await notion.databases.retrieve({ database_id: id })
    const dataSourceId = database.data_sources?.[0]?.id
    if (dataSourceId) return dataSourceId
  } catch {
    // Not a database id — assume it is already a data source id.
  }
  return id
}

/**
 * @param {object} page Notion page object
 * @param {object} names property names
 * @returns {object|null} an item, or null when the row has nothing usable
 */
function toItem(page, names = DEFAULT_PROPERTIES) {
  const props = page.properties ?? {}

  const title = plainText(props[names.title]?.title ?? []).trim()
  if (!title) return null

  const range = props[names.date]?.date
  if (!range?.start) return null

  const start = dateOf(range.start)
  const end = dateOf(range.end)
  const done = Boolean(props[names.done]?.checkbox)

  const item = {
    id: page.id,
    title,
    due: '',
    start: '',
    end: '',
    // Done is the only status a calendar entry can carry.
    status: done ? 'done' : '',
    module: '',
    source: 'calendar',
  }

  if (end && end !== start) {
    // Multi-day entry (a hackathon): keep both ends, all-day convention.
    item.start = `${start}T00:00`
    item.end = `${end}T00:00`
  } else {
    item.due = start
  }

  return item
}

/**
 * @param {{ token?: string, databaseId?: string, properties?: object, now?: Date, client?: object }} [options]
 * @returns {Promise<Array<object>>}
 */
async function readCalendarEvents(options = {}) {
  const token = options.token ?? process.env.NOTION_TOKEN
  const databaseId = options.databaseId ?? process.env.NOTION_CALENDAR_ID

  if (!databaseId) return []
  if (!options.client && !token) throw new Error('readCalendarEvents: missing token')

  const notion = options.client ?? new Client({ auth: token, logger: () => {} })
  const dataSourceId = await resolveDataSourceId(notion, databaseId)
  const names = { ...DEFAULT_PROPERTIES, ...(options.properties ?? {}) }

  const now = options.now ?? new Date()
  const window = currentWeekWindow(now)

  const items = []
  let cursor

  do {
    const response = await notion.dataSources.query({
      data_source_id: dataSourceId,
      start_cursor: cursor,
      page_size: 100,
    })

    for (const page of response.results) {
      const item = toItem(page, names)
      if (!item) continue

      // Only this week, and only from today onwards: no history, no far future.
      const when = (item.start || item.due).slice(0, 10)
      if (when < window.from || when > window.to) continue

      items.push(item)
    }

    cursor = response.has_more ? response.next_cursor : undefined
  } while (cursor)

  return items
}

module.exports = {
  readCalendarEvents,
  toItem,
  resolveDataSourceId,
  currentWeekWindow,
  DEFAULT_PROPERTIES,
}
