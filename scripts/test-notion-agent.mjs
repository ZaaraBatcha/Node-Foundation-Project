// Feature-2, step 3: run the Notion agent against the real database and check it.
//
//   npm run agent:notion
//
// Checks, in order of what the ticket asks for:
//   1. the model returns valid JSON in the agreed shape
//   2. every task comes back, none missing, none invented
//   3. tasks with no date or no module keep empty strings
//   4. prints everything so the output can be checked by hand
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { readNotionTasks } = require('../agents/notion/source.js')
const { extractNotionItems, NotionAgentError } = require('../agents/notion.js')

const FIELD_ORDER = ['id', 'title', 'due', 'status', 'module', 'source']

const token = process.env.NOTION_TOKEN?.trim()
const databaseId = process.env.NOTION_DB_ID?.trim()

if (!token || !databaseId) {
  console.error('✗ Missing NOTION_TOKEN or NOTION_DB_ID in .env')
  process.exit(1)
}

// --- helpers ---------------------------------------------------------------

const blank = (value) => (value === null || value === undefined ? '' : String(value))

function fail(message) {
  console.error(`\n✗ ${message}`)
  process.exit(1)
}

// --- run -------------------------------------------------------------------

try {
  console.log('Reading tasks from Notion…')
  const tasks = await readNotionTasks({ token, databaseId })

  if (tasks.length === 0) fail('No tasks found in the database — nothing to send.')
  console.log(`${tasks.length} task(s) read.\n`)

  console.log('Sending to the Notion agent…')
  const startedAt = Date.now()
  const result = await extractNotionItems(tasks)
  const elapsed = Date.now() - startedAt
  const items = result.items

  console.log(`Agent returned ${items.length} item(s) in ${elapsed} ms.\n`)

  // --- 1. shape ------------------------------------------------------------

  const shapeProblems = []
  items.forEach((item, index) => {
    const keys = Object.keys(item).sort()
    if (keys.join(',') !== [...FIELD_ORDER].sort().join(',')) {
      shapeProblems.push(`item ${index} has keys [${keys.join(', ')}]`)
    }
    if (item.source !== 'notion') shapeProblems.push(`item ${index} has source "${item.source}"`)
    for (const field of ['id', 'title', 'due', 'status', 'module']) {
      if (typeof item[field] !== 'string') shapeProblems.push(`item ${index}.${field} is not a string`)
    }
    if (!item.title.trim()) shapeProblems.push(`item ${index} has an empty title`)
  })

  // --- 2. nothing missing, nothing invented --------------------------------

  const byId = (list) => new Map(list.map((item) => [item.id, item]))
  const sourceById = byId(tasks.map((t) => ({ ...t, id: t.id })))
  const resultById = byId(items)

  const missing = [...sourceById.keys()].filter((id) => !resultById.has(id))
  const invented = [...resultById.keys()].filter((id) => !sourceById.has(id))

  // --- 3. values preserved, empty strings for absent data ------------------

  const valueProblems = []
  for (const [id, source] of sourceById) {
    const returned = resultById.get(id)
    if (!returned) continue

    const expected = {
      title: blank(source.title),
      due: blank(source.due),
      status: blank(source.status),
      module: blank(source.module),
    }

    for (const [field, value] of Object.entries(expected)) {
      if (returned[field] !== value) {
        valueProblems.push(`"${source.title}" ${field}: expected "${value}", got "${returned[field]}"`)
      }
    }
  }

  // --- 4. show it, for checking by hand ------------------------------------

  console.log('Input → output, per task:\n')
  for (const source of tasks) {
    const returned = resultById.get(source.id)
    const mark = returned ? '✓' : '✗'
    const due = returned?.due || '(none)'
    const status = returned?.status || '(none)'
    const module = returned?.module ? `[${returned.module}]` : '[no module]'
    console.log(`  ${mark} ${due.padEnd(10)} ${status.padEnd(12)} ${returned?.title ?? source.title} ${module}`)
  }

  const emptyDue = items.filter((item) => item.due === '').length
  const emptyModule = items.filter((item) => item.module === '').length
  console.log(`\n  empty due: ${emptyDue}   empty module: ${emptyModule}   (both must be "" not null)`)

  // --- verdict -------------------------------------------------------------

  const problems = [
    ...shapeProblems.map((p) => `shape: ${p}`),
    ...missing.map((id) => `missing: ${id}`),
    ...invented.map((id) => `invented: ${id}`),
    ...valueProblems.map((p) => `value: ${p}`),
  ]

  if (items.length !== tasks.length) {
    problems.unshift(`count: sent ${tasks.length}, received ${items.length}`)
  }

  if (problems.length > 0) {
    console.error('\n✗ Agent output does not match the source data:')
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exit(1)
  }

  console.log(`\n✓ Valid JSON, ${items.length}/${tasks.length} tasks present, no invented tasks,`
    + ' values unchanged, absent values are "".')
} catch (error) {
  if (error instanceof NotionAgentError) fail(error.message)
  fail(`${error?.message ?? error}`)
}
