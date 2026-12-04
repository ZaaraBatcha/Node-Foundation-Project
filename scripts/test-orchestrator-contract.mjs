// Tests for the orchestrator contract (SCRUM-35).
//
//   npm run test:orchestrator-contract
//
// No API calls: every case is a hand-written response.
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { validateLabels, parseLabelResponse, applyLabels, OrchestratorError } = require(
  '../agents/orchestrator/validate.js',
)

const items = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }]

let passed = 0
let failed = 0

function ok(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
    passed += 1
  } catch (error) {
    console.error(`  ✗ ${name}\n      ${error.message}`)
    failed += 1
  }
}

function rejects(name, fn, expected) {
  try {
    fn()
    console.error(`  ✗ ${name} (expected a rejection, got none)`)
    failed += 1
  } catch (error) {
    if (!(error instanceof OrchestratorError)) {
      console.error(`  ✗ ${name} (wrong error type: ${error.name})`)
      failed += 1
      return
    }
    if (expected && !error.message.includes(expected)) {
      console.error(`  ✗ ${name} (message did not mention "${expected}": ${error.message})`)
      failed += 1
      return
    }
    console.log(`  ✓ ${name} — ${error.message.slice(0, 70)}`)
    passed += 1
  }
}

const row = (id, label = 'urgent', reason = 'Due tomorrow.') => ({ id, label, reason })
const response = (...rows) => ({ items: rows })

console.log('Accepting good responses:')

ok('all three items labelled', () => {
  const out = validateLabels(response(row('a'), row('b'), row('c')), items)
  if (out.length !== 3) throw new Error(`expected 3 rows, got ${out.length}`)
})

ok('returns rows in input order, not model order', () => {
  const out = validateLabels(response(row('c'), row('a'), row('b')), items)
  if (out.map((r) => r.id).join(',') !== 'a,b,c') throw new Error(`got ${out.map((r) => r.id).join(',')}`)
})

ok('duplicate id: first one wins, no error', () => {
  const out = validateLabels(
    response(row('a', 'urgent', 'First.'), row('a', 'handled', 'Second.'), row('b'), row('c')),
    items,
  )
  const a = out.find((r) => r.id === 'a')
  if (a.label !== 'urgent') throw new Error(`expected the first label, got ${a.label}`)
})

ok('an empty item list is valid', () => {
  const out = validateLabels(response(), [])
  if (out.length !== 0) throw new Error('expected no rows')
})

ok('reason is trimmed', () => {
  const out = validateLabels(response(row('a', 'urgent', '  spaced  '), row('b'), row('c')), items)
  if (out[0].reason !== 'spaced') throw new Error(`got "${out[0].reason}"`)
})

console.log('\nRejecting bad responses:')

rejects('invented id', () => validateLabels(response(row('a'), row('b'), row('c'), row('zzz')), items), 'never sent')
rejects('unknown label', () => validateLabels(response(row('a', 'high priority'), row('b'), row('c')), items), 'unknown label')
rejects('missing label', () => validateLabels(response({ id: 'a', reason: 'x' }, row('b'), row('c')), items), 'unknown label')
rejects('missing reason', () => validateLabels(response(row('a', 'urgent', ''), row('b'), row('c')), items), 'no reason')
rejects('missing row (silent drop)', () => validateLabels(response(row('a'), row('b')), items), 'missing')
rejects('no items array', () => validateLabels({ nope: true }, items), 'missing an "items" array')
rejects('row with no id', () => validateLabels(response({ label: 'urgent', reason: 'x' }), items), 'no id')

console.log('\nParsing:')
rejects('empty text', () => parseLabelResponse(''), 'empty')
rejects('not JSON', () => parseLabelResponse('Sure! Here are your labels:'), 'valid JSON')

console.log('\nApplying labels:')
ok('attaches label and reason, leaves others alone', () => {
  const labels = validateLabels(response(row('a'), row('b'), row('c')), items)
  const merged = applyLabels(items, labels)
  if (merged[0].label !== 'urgent' || merged[0].reason !== 'Due tomorrow.') throw new Error('label not applied')
  if (merged[0].title !== 'A') throw new Error('original fields lost')
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
