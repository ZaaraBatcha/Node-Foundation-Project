// Tests the fixed rules and the fallback (SCRUM-40).
//
//   npm run test:orchestrator-rules
//
// Three parts:
//   1. the rules scored against the hand-labelled set
//   2. the workload escalation, which the fixture cannot exercise
//   3. the fallback actually engaging when the model fails
//
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { labelByRules, applyRules, BUSY_THRESHOLD } = require('../agents/orchestrator/rules.js')
const { labelItems } = require('../agents/orchestrator.js')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'fixtures', 'labels-test-set.json'), 'utf8'))

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

console.log('1. Rules scored against the hand-labelled set:')
{
  const { items } = applyRules(fixture.items, fixture.today)
  const expected = new Map(fixture.items.map((item) => [item.id, item.expectedLabel]))
  const disagreements = items.filter((item) => item.label !== expected.get(item.id))

  for (const item of disagreements) {
    console.log(`      ${item.title.slice(0, 40)}: want ${expected.get(item.id)}, got ${item.label}`)
  }
  check(disagreements.length === 0, `${items.length - disagreements.length}/${items.length} agreed`)
}

console.log('\n2. Workload escalation (not exercised by the fixture):')
{
  const busy = [1, 1, 2, 2, 2].map((days, n) => ({
    id: `busy${n}`,
    title: `item ${n}`,
    due: `2026-12-0${4 + days}`,
    start: '',
    status: 'not started',
    source: 'notion',
  }))
  // 5 items within 48 h, plus one due in 5 days that should be escalated.
  busy.push({
    id: 'later',
    title: 'due next week',
    due: '2026-12-09',
    start: '',
    status: 'not started',
    source: 'notion',
  })

  const labelled = labelByRules(busy, '2026-12-04')
  const later = labelled.find((item) => item.id === 'later')

  check(BUSY_THRESHOLD === 5, 'threshold is 5')
  check(later.label === 'urgent', `5 items within 48 h escalates a 5-day item to urgent (got ${later.label})`)
  check(/things are due within 2 days/.test(later.reason), `reason names the workload (got "${later.reason}")`)

  // With one fewer, it should not escalate. (Keep the item we assert on!)
  const calmer = busy.filter((item) => item.id !== 'busy4')
  const notBusy = labelByRules(calmer, '2026-12-04').find((item) => item.id === 'later')
  check(notBusy.label === 'needs attention', `4 items within 48 h does not escalate (got ${notBusy.label})`)
}

console.log('\n3. Fallback engages when the model fails:')
{
  const items = fixture.items.slice(0, 3)
  const result = await labelItems(items, { apiKey: 'deliberately_invalid_key', today: fixture.today })
  check(result.used === 'rules', `fell back to the rules (used: ${result.used})`)
  check(
    result.items.every((item) => item.label && item.reason),
    'every item still has a label and reason',
  )
}

console.log(failures === 0 ? '\n✓ All rule checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
