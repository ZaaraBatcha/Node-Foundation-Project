// Scores the orchestrator prompt against the hand-labelled test set.
//
//   npm run test:orchestrator
//
// Prints agreement, and lists every disagreement with the reason the model gave.
// A disagreement is not automatically a model failure: it might be the answer key
// that needs another look. Exit code is 0 unless the response itself was invalid.
//
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { labelItems } = require('../agents/orchestrator.js')
const { OrchestratorError } = require('../agents/orchestrator/validate.js')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'fixtures', 'labels-test-set.json'), 'utf8'))

try {
  console.log(`Test set: ${fixture.items.length} items, labelled for ${fixture.today}`)
  console.log(`Workload: ${JSON.stringify(fixture.workload)}\n`)

  const startedAt = Date.now()
  // noFallback: measure the MODEL, not the rules it would fall back to.
  const { items, used } = await labelItems(fixture.items, { today: fixture.today, noFallback: true })
  const elapsed = Date.now() - startedAt

  const byId = new Map(items.map((item) => [item.id, item]))

  const rows = fixture.items.map((expected) => {
    const actual = byId.get(expected.id)
    return {
      title: expected.title,
      want: expected.expectedLabel,
      got: actual?.label ?? '(missing)',
      reason: actual?.reason ?? '',
      agree: actual?.label === expected.expectedLabel,
    }
  })

  const agreed = rows.filter((row) => row.agree).length

  for (const row of rows) {
    const mark = row.agree ? '✓' : '✗'
    console.log(`  ${mark} ${row.got.padEnd(15)} ${row.title.slice(0, 44)}`)
  }

  const disagreements = rows.filter((row) => !row.agree)

  if (disagreements.length > 0) {
    console.log('\nDisagreements:')
    for (const row of disagreements) {
      console.log(`  · ${row.title}`)
      console.log(`      expected: ${row.want}`)
      console.log(`      got:      ${row.got} — "${row.reason}"`)
    }
  }

  console.log(`\nScore: ${agreed}/${rows.length} agreed in ${elapsed} ms (labelled by: ${used})`)

  const counts = {}
  for (const row of rows) counts[row.got] = (counts[row.got] ?? 0) + 1
  console.log(`Labels used: ${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(' · ')}`)
} catch (error) {
  if (error instanceof OrchestratorError) {
    console.error(`\n✗ Orchestrator response rejected: ${error.message}`)
    process.exit(1)
  }
  console.error(`\n✗ ${error?.message ?? error}`)
  process.exit(1)
}
