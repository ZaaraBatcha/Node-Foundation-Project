// Scores the Notion page agent against the messy-checkbox fixture (SCRUM-B).
//
//   npm run test:notion-page-agent
//
// Compares the due date and the title for each line. A disagreement is not
// automatically a model failure — the expected answer might be wrong. Titles are
// compared exactly, because the prompt forbids rewriting them.
//
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { extractPageItems, NotionAgentError } = require('../agents/notion.js')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'fixtures', 'page-checks.json'), 'utf8'))

const blocks = fixture.items.map((item) => ({ id: item.id, text: item.text, checked: item.checked }))

try {
  const startedAt = Date.now()
  const items = await extractPageItems(blocks, { today: fixture.today })
  const elapsed = Date.now() - startedAt

  const byId = new Map(items.map((item) => [item.id, item]))
  let dueAgreed = 0
  let titleAgreed = 0

  for (const expected of fixture.items) {
    const actual = byId.get(expected.id)
    const dueOk = actual?.due === expected.expectedDue
    const titleOk = actual?.title === expected.expectedTitle
    if (dueOk) dueAgreed += 1
    if (titleOk) titleAgreed += 1

    const mark = dueOk && titleOk ? '✓' : '✗'
    console.log(`  ${mark} ${String(actual?.due ?? '(none)').padEnd(11)} ${JSON.stringify(actual?.title ?? '').slice(0, 44)}`)

    if (!dueOk) {
      console.log(`      due:  want ${JSON.stringify(expected.expectedDue)}, got ${JSON.stringify(actual?.due)}`)
    }
    if (!titleOk) {
      console.log(`      title: want ${JSON.stringify(expected.expectedTitle)}`)
      console.log(`             got  ${JSON.stringify(actual?.title)}`)
    }
  }

  console.log(`\nDates:  ${dueAgreed}/${fixture.items.length}`)
  console.log(`Titles: ${titleAgreed}/${fixture.items.length}`)
  console.log(`Time:   ${elapsed} ms`)
} catch (error) {
  if (error instanceof NotionAgentError) {
    console.error(`\n✗ Page agent response rejected: ${error.message}`)
    process.exit(1)
  }
  console.error(`\n✗ ${error?.message ?? error}`)
  process.exit(1)
}
