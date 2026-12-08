// Tests the refresh budget: the widget must never wait indefinitely, and the rules
// must answer when there is no time left for the model.
//
//   npm run test:refresh-budget
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { withDeadline } = require('../agents/deadline.js')
const { fromPageBlock } = require('../electron/tasks.js')
const { labelItems } = require('../agents/orchestrator.js')
const {
  REFRESH_BUDGET_MS,
  SOURCE_BUDGET_MS,
  MODEL_BUDGET_MS,
  GMAIL_MODEL_BUDGET_MS,
} = require('../agents/limits.js')

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

const slow = (ms) => new Promise((resolve) => setTimeout(() => resolve('done'), ms))
const fails = (ms, message) =>
  new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))

console.log('1. withDeadline:')
{
  const value = await withDeadline(slow(20), 200, 'Fast source')
  check(value === 'done', 'a fast source resolves normally')

  const started = Date.now()
  let error
  try {
    await withDeadline(slow(500), 60, 'Slow source')
  } catch (caught) {
    error = caught
  }
  const elapsed = Date.now() - started

  check(error?.kind === 'timeout', 'a slow source fails with kind "timeout"')
  check(elapsed < 200, `it fails on schedule, not when the source finishes (${elapsed}ms)`)
  check(/Slow source/.test(error?.message ?? ''), 'the message names which source stalled')

  let skipped
  try {
    await withDeadline(slow(10), 0, 'Skipped source')
  } catch (caught) {
    skipped = caught
  }
  check(skipped?.kind === 'timeout', 'a spent budget skips the source immediately')

  // A rejection from the source itself is passed through, not reported as a timeout.
  let sourceError
  try {
    await withDeadline(fails(10, 'Notion said no'), 200, 'Failing source')
  } catch (caught) {
    sourceError = caught
  }
  check(sourceError?.message === 'Notion said no', 'the source\'s own error is passed through')
}

console.log('\n2. Labelling with no time left:')
{
  const items = [
    { id: 'a', title: 'Overdue essay', due: '2026-11-01', source: 'notion' },
    { id: 'b', title: 'Read chapter', due: '', source: 'notion' },
  ]

  const started = Date.now()
  const result = await labelItems(items, { timeoutMs: 0 })
  const elapsed = Date.now() - started

  check(result.used === 'rules', 'falls back to the fixed rules')
  check(result.items.every((item) => Boolean(item.label)), 'every item still has a label')
  check(elapsed < 100, `answers immediately (${elapsed}ms, no network)`)
}

console.log('\n3. Falling back to rows when the model is out:')
{
  const checked = fromPageBlock({ id: 'b1', text: 'Read chapter 4', checked: true })
  const open = fromPageBlock({ id: 'b2', text: 'Write notes', checked: false })

  check(checked.status === 'done', 'a checked block becomes status "done"')
  check(open.status === 'not started', 'an unchecked block becomes "not started"')
  check(open.source === 'notion-page', 'the source is preserved, so badges and dedupe still work')
  check(open.title === 'Write notes' && open.due === '', 'title is kept and the missing date is empty')
}

console.log('\n4. The budget chain:')
{
  check(SOURCE_BUDGET_MS < REFRESH_BUDGET_MS, 'sources finish before the whole refresh must')
  check(GMAIL_MODEL_BUDGET_MS > MODEL_BUDGET_MS, 'Gmail gets a larger model budget than the structured sources')
  check(REFRESH_BUDGET_MS === 15_000, 'the whole refresh is capped at 15s')
}

console.log(failures === 0 ? '\n✓ All refresh-budget checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
