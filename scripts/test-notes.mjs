// Tests for the local notes/reminders store and the presentation helpers.
//
//   npm run test:notes
//
import { createRequire } from 'node:module'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const store = require('../electron/notes-store.js')
const { reminderAge, sortReminders } = await import('../src/lib/reminders.mjs')
const { withoutDismissed, dismissedCount, asHandledRows } = await import('../src/lib/dismissals.mjs')

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'briefing-notes-'))

console.log('1. Empty and corrupt files:')
{
  const fresh = store.readState(dir)
  check(Object.keys(fresh.itemNotes).length === 0, 'no notes by default')
  check(Array.isArray(fresh.reminders) && fresh.reminders.length === 0, 'no reminders by default')

  writeFileSync(path.join(dir, store.FILE_NAME), '{ not json')
  const broken = store.readState(dir)
  check(broken.reminders.length === 0, 'a corrupt file is ignored, not thrown')

  writeFileSync(path.join(dir, store.FILE_NAME), JSON.stringify({ version: 99, reminders: [{}] }))
  const oldVersion = store.readState(dir)
  check(oldVersion.version === store.VERSION, 'an older/newer version starts from empty')
}

console.log('\n2. Notes on items:')
{
  let state = store.saveNote(dir, 'item-1', '  Ask about the extension  ')
  check(state.itemNotes['item-1']?.text === 'Ask about the extension', 'the note is stored, trimmed')
  check(Boolean(state.itemNotes['item-1']?.updatedAt), 'it records when the note changed')

  state = store.saveNote(dir, 'item-1', 'Rewritten')
  check(state.itemNotes['item-1']?.text === 'Rewritten', 'saving again replaces the note')

  state = store.saveNote(dir, 'item-1', '   ')
  check(!state.itemNotes['item-1'], 'an empty note deletes it')

  state = store.saveNote(dir, 'item-2', 'x'.repeat(900))
  check(state.itemNotes['item-2'].text.length === store.MAX_NOTE_LENGTH, 'long notes are capped')

  const guarded = store.saveNote(dir, '', 'orphan')
  check(Object.keys(guarded.itemNotes).length === 1, 'a note with no item id is ignored')
}

console.log('\n3. Reminders:')
{
  let state = store.addReminder(dir, '  Call mum  ')
  check(state.reminders[0]?.text === 'Call mum', 'reminder added, trimmed')
  check(state.reminders[0]?.done === false, 'new reminders are open')

  const before = state.reminders.length
  state = store.addReminder(dir, '   ')
  check(state.reminders.length === before, 'empty reminders are ignored')

  state = store.addReminder(dir, 'Print the report')
  check(state.reminders[0].text === 'Print the report', 'newest first')

  const id = state.reminders[0].id
  state = store.toggleReminder(dir, id)
  check(state.reminders.find((entry) => entry.id === id)?.done === true, 'toggle marks done')
  state = store.toggleReminder(dir, id)
  check(state.reminders.find((entry) => entry.id === id)?.done === false, 'toggle works both ways')

  const count = state.reminders.length
  state = store.removeReminder(dir, id)
  check(state.reminders.length === count - 1, 'delete removes it')
  check(store.removeReminder(dir, 'nope').reminders.length === count - 1, 'deleting an unknown id is safe')
}

console.log('\n4. Reminder presentation:')
{
  const now = new Date(2026, 11, 8, 9, 0, 0)
  check(reminderAge(new Date(2026, 11, 8, 7, 0).toISOString(), now) === 'today', 'same day → today')
  check(reminderAge(new Date(2026, 11, 7, 23, 55).toISOString(), now) === 'yesterday', 'yesterday by calendar day')
  check(reminderAge(new Date(2026, 11, 4).toISOString(), now) === '4 days ago', 'counts days')
  check(reminderAge(new Date(2026, 10, 24).toISOString(), now) === '2 weeks ago', 'counts weeks')
  check(reminderAge('nonsense', now) === '', 'an unreadable date renders nothing')

  const sorted = sortReminders([
    { id: 'done-new', done: true, createdAt: '2026-12-08T10:00:00.000Z' },
    { id: 'open-old', done: false, createdAt: '2026-12-01T10:00:00.000Z' },
    { id: 'open-new', done: false, createdAt: '2026-12-07T10:00:00.000Z' },
  ])
  check(
    sorted.map((entry) => entry.id).join(',') === 'open-new,open-old,done-new',
    'open first, newest first, done last',
  )
}

console.log('\n5. Dismissed emails:')
{
  let state = store.dismissItem(dir, { id: 'g1', title: 'Winter Social', source: 'gmail' })
  check(state.dismissed.length === 1, 'an email can be hidden')
  check(state.dismissed[0].title === 'Winter Social', 'its title is kept for the restore list')

  state = store.dismissItem(dir, { id: 'g1', title: 'Winter Social', source: 'gmail' })
  check(state.dismissed.length === 1, 'hiding twice does not duplicate it')

  state = store.dismissItem(dir, { id: '', title: 'no id' })
  check(state.dismissed.length === 1, 'an item with no id is ignored')

  state = store.restoreItem(dir, 'g1')
  check(state.dismissed.length === 0, 'restore removes it')
  check(store.restoreItem(dir, 'g1').dismissed.length === 0, 'restoring twice is safe')
}

console.log('\n5b. Permanent deletion:')
{
  let state = store.dismissItem(dir, { id: 'g2', title: 'Winter Social', source: 'gmail' })
  check(state.dismissed.length === 1, 'dismissed first')

  state = store.purgeItem(dir, 'g2')
  check(state.dismissed.length === 0, 'purging removes it from dismissed')
  check(state.purged.some((entry) => entry.id === 'g2'), 'the id goes on the purge list')
  check(state.purged[0].title === 'Winter Social', 'title kept for the record')

  state = store.purgeItem(dir, 'g2')
  check(state.purged.filter((entry) => entry.id === 'g2').length === 1, 'purging twice does not duplicate')

  state = store.purgeItem(dir, '')
  check(state.purged.length === 1, 'an empty id is ignored')
  check(store.readState(dir).purged.length === 1, 'it is written to disk')
}

console.log('\n6. Filtering uses the same ids:')
{
  const items = [
    { id: 'a', label: 'urgent' },
    { id: 'b', label: 'needs attention' },
    { id: 'c', label: 'urgent' },
  ]
  const hidden = [{ id: 'a' }, { id: 'nope' }]

  check(
    withoutDismissed(items, hidden).map((item) => item.id).join(',') === 'b,c',
    'hidden items are removed, order kept',
  )
  check(withoutDismissed(items, []).length === 3, 'no dismissals changes nothing')
  check(dismissedCount(items, hidden) === 1, 'counts only ids that are present')
  check(
    withoutDismissed(items, hidden).filter((item) => item.label === 'urgent').length === 1,
    'a dismissed urgent item can no longer inflate the weather count',
  )

  const rows = asHandledRows([
    { id: 'g9', title: 'Winter Social', source: 'gmail', hiddenAt: '2026-12-08T17:00:00.000Z' },
    { id: 'g10', title: '', source: 'notion' },
  ])
  check(rows.every((row) => row.label === 'handled'), 'deleted items come back as handled')
  check(rows.every((row) => row.deleted === true), 'they are marked so the popup can offer Restore')
  check(rows[0].title === 'Winter Social' && rows[0].source === 'gmail', 'title and source survive')
  check(rows[1].title === 'Untitled', 'a missing title does not render blank')
}

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? '\n✓ All notes/reminders checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
