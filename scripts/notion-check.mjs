// Feature-2: prove the app can read the Notion tasks database.
//
//   npm run notion:check
//
// Prints the schema and the task titles. Read-only: the client only calls
// databases.retrieve / dataSources.retrieve / dataSources.query.
//
import { Client, LogLevel } from '@notionhq/client'

const token = process.env.NOTION_TOKEN?.trim()
const databaseId = process.env.NOTION_DB_ID?.trim()

const missing = []
if (!token) missing.push('NOTION_TOKEN')
if (!databaseId) missing.push('NOTION_DB_ID')

if (missing.length > 0) {
  console.error(`✗ Missing from .env: ${missing.join(', ')}`)
  console.error('  Copy .env.example to .env and fill in the values.')
  process.exit(1)
}

const notion = new Client({
  auth: token,
  // Only used to exercise the "Notion unreachable" path in testing.
  ...(process.env.NOTION_BASE_URL ? { baseUrl: process.env.NOTION_BASE_URL } : {}),
  // The SDK logs a verbose warning for every failed attempt, including retries.
  // Keep real errors, drop the noise — we report failures ourselves below.
  logger: (level, message, extraInfo) => {
    if (level === LogLevel.ERROR) console.error(`[notion] ${message}`, extraInfo)
  },
})

// --- mapping helpers -------------------------------------------------------

const plainText = (richText = []) => richText.map((t) => t.plain_text).join('')

// A Notion property is always a typed wrapper, never a bare value.
function readProperty(property) {
  if (!property) return null

  switch (property.type) {
    case 'title':
      return plainText(property.title)
    case 'rich_text':
      return plainText(property.rich_text)
    case 'select':
      return property.select?.name ?? null
    case 'status':
      return property.status?.name ?? null
    case 'multi_select':
      return property.multi_select.map((option) => option.name).join(', ') || null
    case 'date':
      return property.date?.start ?? null
    default:
      return null
  }
}

// Notion page -> the item shape the widget already uses (see src/lib/items.js).
function toItem(page) {
  const props = page.properties
  return {
    id: page.id,
    title: readProperty(props.Name),
    due: readProperty(props.Due),
    status: readProperty(props.Status),
    module: readProperty(props.Module),
    source: 'notion',
  }
}

// --- error messages --------------------------------------------------------

// Turn Notion's error codes into something a human can act on. Every branch is a
// different fix, which is the point — "it broke" is not a message.
function describeError(error) {
  switch (error?.code) {
    case 'unauthorized':
      return 'The Notion token was rejected. It may be wrong, revoked, or belong to a different workspace. Copy it again from the connection’s Configuration tab.'
    case 'restricted_resource':
      return 'The connection can reach this database but is not allowed to read it. Check its Capabilities — "Read content" must be on.'
    case 'object_not_found':
      return 'Notion could not find that database. Check NOTION_DB_ID, and make sure the database is shared with the connection (••• → Connections → Add connection).'
    case 'validation_error':
      return 'Notion rejected the request as invalid. That usually means a malformed database ID.'
    case 'rate_limited':
      return 'Rate limited by Notion. Wait a minute and run it again.'
  }

  // Network failures never reach Notion, so they carry no Notion error code.
  const networkCode = error?.cause?.code ?? error?.code
  if (networkCode === 'ENOTFOUND' || networkCode === 'EAI_AGAIN') {
    return 'Could not reach Notion — the hostname did not resolve. Check your internet connection.'
  }
  if (networkCode === 'ECONNREFUSED' || networkCode === 'ECONNRESET') {
    return 'Could not reach Notion — the connection was refused or dropped. Check your internet connection.'
  }
  if (error instanceof TypeError && /fetch failed/i.test(error.message)) {
    return 'Could not reach Notion — the network request failed. Check your internet connection.'
  }

  return `Unexpected error: ${error?.message ?? String(error)}`
}

// --- read ------------------------------------------------------------------

try {
  // Since API version 2025-09-03 a database is a container; the rows live in a
  // data source. Query the data source, not the database.
  const database = await notion.databases.retrieve({ database_id: databaseId })
  const dataSourceId = database.data_sources?.[0]?.id

  if (!dataSourceId) {
    console.error('✗ No data source found on this database.')
    process.exit(1)
  }

  const dataSource = await notion.dataSources.retrieve({ data_source_id: dataSourceId })

  console.log(`Database:    ${plainText(dataSource.title) || '(untitled)'}`)
  console.log(`Data source: ${dataSourceId}`)
  console.log('\nSchema:')
  for (const [name, property] of Object.entries(dataSource.properties)) {
    console.log(`  ${name.padEnd(12)} ${property.type}`)
  }

  const response = await notion.dataSources.query({
    data_source_id: dataSourceId,
    page_size: 100,
  })

  const items = response.results.map(toItem)

  console.log(`\n${items.length} task(s) returned:\n`)
  for (const item of items) {
    const due = item.due ? item.due.slice(0, 10) : 'no date '
    const status = item.status ?? '—'
    const module = item.module ? `[${item.module}]` : ''
    console.log(`  ${due}  ${status.padEnd(12)} ${item.title} ${module}`.trimEnd())
  }

  if (items.length < 3) {
    console.error(`\n✗ Expected at least 3 tasks, got ${items.length}.`)
    process.exit(1)
  }

  console.log('\n✓ Connection works (read-only).')
} catch (error) {
  console.error('\n✗ Could not read the Notion database.')
  console.error(`  ${describeError(error)}`)

  // Keep Notion's own wording available, but below the actionable message.
  const detail = error?.body?.message ?? error?.message
  if (error?.code && detail) {
    console.error(`  (Notion said: ${error.code} — ${detail})`)
  } else if (detail) {
    console.error(`  (detail: ${detail})`)
  }

  process.exit(1)
}
