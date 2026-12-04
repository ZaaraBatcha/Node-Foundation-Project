// Feature-3, step 4: run the Gmail agent against the real inbox and check it.
//
//   npm run agent:gmail
//
// The agent is allowed to DROP emails (that is its job). It is not allowed to
// invent, rename or duplicate them — those are treated as failures.
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { readRecentEmails } = require('../agents/gmail/source.js')
const { extractGmailItems, GmailAgentError } = require('../agents/gmail.js')

const FIELD_ORDER = ['id', 'title', 'due', 'start', 'end', 'status', 'module', 'source']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

function fail(message) {
  console.error(`\n✗ ${message}`)
  process.exit(1)
}

try {
  console.log('Reading recent emails…')
  const emails = await readRecentEmails()
  console.log(`${emails.length} email(s) read.\n`)

  if (emails.length === 0) fail('No emails matched the query — nothing to send.')

  console.log('Sending to the Gmail agent…')
  const startedAt = Date.now()
  const result = await extractGmailItems(emails)
  const elapsed = Date.now() - startedAt
  const items = result.items

  console.log(`Agent kept ${items.length} of ${emails.length} in ${elapsed} ms.\n`)

  // --- invariants ----------------------------------------------------------

  const sourceById = new Map(emails.map((email) => [email.id, email]))
  const problems = []

  for (const item of items) {
    const keys = Object.keys(item).sort()
    if (keys.join(',') !== [...FIELD_ORDER].sort().join(',')) {
      problems.push(`shape: kept item has keys [${keys.join(', ')}]`)
    }
    if (item.source !== 'gmail') problems.push(`shape: source is "${item.source}"`)

    const source = sourceById.get(item.id)
    if (!source) {
      problems.push(`invented: ${item.id} was never sent to the agent`)
      continue
    }
    if (item.title !== source.subject) {
      problems.push(`renamed: "${source.subject}" came back as "${item.title}"`)
    }
    if (item.due !== '' && !ISO_DATE.test(item.due)) {
      problems.push(`bad date: ${item.id} has due "${item.due}"`)
    }
    for (const field of ['start', 'end']) {
      if (item[field] !== '' && !ISO_DATETIME.test(item[field])) {
        problems.push(`bad datetime: ${item.id} has ${field} "${item[field]}"`)
      }
    }
    if (item.start === '' && item.end !== '') {
      problems.push(`bad event: ${item.id} has an end but no start`)
    }
    if (item.due !== '' && item.start !== '') {
      problems.push(`ambiguous: ${item.id} has both a due date and an event start`)
    }
  }

  const ids = items.map((item) => item.id)
  if (new Set(ids).size !== ids.length) problems.push('duplicate: the same email appears twice')

  const starts = items.map((item) => item.start).filter(Boolean)
  if (new Set(starts).size !== starts.length) {
    problems.push('duplicate event: two rows share the same start time')
  }

  // --- show it, for checking by hand ---------------------------------------

  const keptById = new Map(items.map((item) => [item.id, item]))

  console.log('Every email, and what the agent did with it:\n')
  for (const email of emails) {
    const kept = keptById.get(email.id)
    const from = email.from.replace(/<.*>/, '').trim().slice(0, 22)

    if (kept) {
      const when = kept.start
        ? `${kept.start}${kept.end ? ` → ${kept.end.slice(11)}` : ''}`
        : kept.due || '(no date)'
      const status = kept.status || '-'
      console.log(`  ✓ KEEP  ${when.padEnd(30)} ${status.padEnd(11)} ${email.subject.slice(0, 40)}`)
    } else {
      console.log(`  · drop  ${''.padEnd(30)} ${''.padEnd(11)} ${email.subject.slice(0, 40)}`)
    }
    console.log(`          ${from}`)
  }

  // --- verdict -------------------------------------------------------------

  if (problems.length > 0) {
    console.error('\n✗ Agent output breaks the contract:')
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exit(1)
  }

  console.log(
    `\n✓ Kept ${items.length}/${emails.length}. No invented emails, no renamed subjects, no duplicates.`,
  )
} catch (error) {
  if (error instanceof GmailAgentError) fail(error.message)
  fail(`${error?.message ?? error}`)
}
