// Tests the cross-source duplicate rule.
//
//   npm run test:dedupe
//
import { dedupeItems } from '../src/lib/dedupe.mjs'

const item = (id, title, extra = {}) => ({ id, title, source: 'notion', due: '', start: '', ...extra })

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

const ids = (list) => list.map((entry) => entry.id).join(',')

console.log('Duplicate handling:')

check(ids(dedupeItems([item('a', 'mai week 8')])) === 'a', 'a single item passes through')

check(
  ids(dedupeItems([item('db', 'mai week 8'), item('pg', 'mai week 8', { source: 'notion-page' })])) === 'db',
  'same title from database and page → the database row wins',
)

check(
  ids(dedupeItems([item('pg', 'mai week 8', { source: 'notion-page' }), item('db', 'mai week 8')])) === 'pg',
  'order is respected: the first seen is kept',
)

check(
  dedupeItems([item('pg', 'mai week 8', { source: 'notion-page' }), item('db', 'mai week 8', { due: '2026-12-10' })])[0]
    .id === 'db',
  'an undated copy is replaced by a dated one',
)

check(
  dedupeItems([item('db', 'mai week 8', { due: '2026-12-10' }), item('pg', 'mai week 8', { source: 'notion-page' })])[0]
    .id === 'db',
  'a dated copy is not replaced by an undated one',
)

check(
  dedupeItems([item('a', 'MAI  Week 8'), item('b', 'mai week 8')]).length === 1,
  'case and extra spacing do not create duplicates',
)

check(
  dedupeItems([item('a', 'mai week 8'), item('b', 'mai week 9')]).length === 2,
  'different titles both stay',
)

check(
  dedupeItems([item('a', 'week 8'), item('a', 'week 8')]).length === 1,
  'the same item twice collapses',
)

check(
  dedupeItems([item('a', ''), item('b', '')]).length === 0,
  'blank titles are dropped rather than merged into one mystery row',
)

check(dedupeItems([]).length === 0, 'empty input → empty output')

console.log(failures === 0 ? '\n✓ All dedupe checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
