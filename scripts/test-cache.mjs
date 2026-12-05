// Tests for the briefing cache (SCRUM-86).
//
//   npm run test:cache
//
// Uses a temporary directory, so it never touches the real app data.
//
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { saveCache, readCache, clearCache, CACHE_VERSION, FILE_NAME } = require('../electron/cache.js')

const dir = mkdtempSync(path.join(tmpdir(), 'widget-cache-'))
const items = [
  { id: 'a', title: 'one', due: '2026-12-06', label: 'urgent', reason: 'Due in 1 day.' },
  { id: 'b', title: 'two', due: '', label: 'needs attention', reason: 'No deadline set.' },
]

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

console.log('Cache behaviour:')

check(readCache(dir) === null, 'no cache yet → null')

saveCache(dir, items, new Date('2026-12-05T18:44:00Z'))
const read = readCache(dir)

check(read !== null, 'saved then read back')
check(read.items.length === 2, `kept both items (got ${read?.items?.length})`)
check(read.items[0].label === 'urgent', 'labels survive the round trip')
check(read.savedAt === '2026-12-05T18:44:00.000Z', `timestamp preserved (got ${read?.savedAt})`)

console.log('\nCorrupt and stale caches:')

writeFileSync(path.join(dir, FILE_NAME), '{ not json')
check(readCache(dir) === null, 'unreadable file → null, not a crash')

writeFileSync(path.join(dir, FILE_NAME), JSON.stringify({ version: CACHE_VERSION, items: [] }))
check(readCache(dir) === null, 'empty item list → null')

writeFileSync(
  path.join(dir, FILE_NAME),
  JSON.stringify({ version: CACHE_VERSION + 1, savedAt: '2026-12-05T00:00:00Z', items }),
)
check(readCache(dir) === null, 'newer version → null')

writeFileSync(
  path.join(dir, FILE_NAME),
  JSON.stringify({ version: CACHE_VERSION - 1, savedAt: '2026-12-05T00:00:00Z', items }),
)
check(readCache(dir) === null, 'older version → null')

writeFileSync(path.join(dir, FILE_NAME), JSON.stringify({ version: CACHE_VERSION, items }))
check(readCache(dir) === null, 'missing savedAt → null')

console.log('\nWriting edge cases:')

saveCache(dir, [])
check(readCache(dir) === null, 'empty list is never saved')

saveCache(dir, items)
clearCache(dir)
check(readCache(dir) === null, 'clearCache removes it')
check(clearCache(dir) === undefined, 'clearCache on a missing file does not throw')

rmSync(dir, { recursive: true, force: true })

console.log(failures === 0 ? '\n✓ All cache checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
