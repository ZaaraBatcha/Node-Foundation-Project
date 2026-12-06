// Regression tests for the failed-refresh merge (SCRUM-55).
//
//   npm run test:refresh-merge
//
// The bug: a failed refresh replaced the list with the successful sources' items —
// which is nothing when everything failed — so the widget went blank while the
// notice said "Showing your last list".
//
import { mergeRefresh } from '../src/lib/refresh.mjs'

const item = (id, source) => ({ id, source, title: id })
const previous = [item('n1', 'notion'), item('n2', 'notion'), item('g1', 'gmail')]

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

const ids = (items) => items.map((entry) => entry.id).sort().join(',')

console.log('Merge after a refresh:')

check(
  ids(mergeRefresh({ previous, incoming: [item('n3', 'notion'), item('g2', 'gmail')], failedSources: [] })) ===
    'g2,n3',
  'nothing failed → only the new items',
)

check(
  ids(mergeRefresh({ previous, incoming: [item('g2', 'gmail')], failedSources: ['notion'] })) ===
    'g2,n1,n2',
  'Notion failed → its old rows are kept alongside the new Gmail data',
)

check(
  ids(mergeRefresh({ previous, incoming: [item('n3', 'notion')], failedSources: ['gmail'] })) ===
    'g1,n3',
  'Gmail failed → its old row is kept alongside the new Notion data',
)

check(
  ids(mergeRefresh({ previous, incoming: [], failedSources: ['notion', 'gmail'] })) ===
    'g1,n1,n2',
  'everything failed → the previous list survives (the bug)',
)

check(
  mergeRefresh({ previous: [], incoming: [], failedSources: ['notion', 'gmail'] }).length === 0,
  'first ever load with no data → empty, so the fallback/notice path applies',
)

check(
  mergeRefresh({ previous, incoming: [], failedSources: ['notion', 'gmail'] }).every((entry) =>
    previous.some((old) => old.id === entry.id),
  ),
  'nothing invented: only ids that already existed come back',
)

console.log(failures === 0 ? '\n✓ All merge checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
