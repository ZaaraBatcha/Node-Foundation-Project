// Tests the calendar mapping (deterministic — no model involved).
//
//   npm run test:calendar
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { toItem, currentWeekWindow } = require('../agents/notion/calendar-source.js')

const pageWith = ({ title, start, end = null, done = false, tags = [] }) => ({
  id: 'row-' + title,
  properties: {
    Name: { title: [{ plain_text: title }] },
    Date: { date: start ? { start, end } : null },
    done: { checkbox: done },
    Tags: { multi_select: tags.map((name) => ({ name })) },
  },
})

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

console.log('Calendar mapping:')

{
  const item = toItem(pageWith({ title: 'COURSEWORK DEADLINE', start: '2026-12-07' }))
  check(item.due === '2026-12-07', 'a single date becomes due')
  check(item.start === '' && item.end === '', 'no event window for a single date')
  check(item.source === 'calendar', 'source is calendar')
  check(item.title === 'COURSEWORK DEADLINE', 'title copied exactly')
}

{
  const item = toItem(pageWith({ title: 'hackathon', start: '2026-12-12', end: '2026-12-13' }))
  check(item.start === '2026-12-12T00:00' && item.end === '2026-12-13T00:00', 'a range becomes start/end (all-day)')
  check(item.due === '', 'a range does not also set due')
}

{
  const item = toItem(pageWith({ title: 'mentor meeting', start: '2026-11-14', done: true }))
  check(item.status === 'done', 'checked → done (which the orchestrator labels handled)')
}

{
  const item = toItem(pageWith({ title: 'open task', start: '2026-12-01', done: false }))
  check(item.status === '', 'unchecked → no status')
}

{
  const item = toItem(pageWith({ title: 'x', start: '2026-12-05', tags: ['events', 'node'] }))
  check(item.module === '', 'tags are not treated as modules')
}

check(toItem(pageWith({ title: '', start: '2026-12-05' })) === null, 'a row with no title is skipped')
check(toItem(pageWith({ title: 'no date' })) === null, 'a row with no date is skipped')

console.log('\nWeek window (today → Sunday):')

{
  const sunday = currentWeekWindow(new Date('2026-12-06T12:00:00'))
  check(sunday.from === '2026-12-06' && sunday.to === '2026-12-06', 'on a Sunday the window is just that day')
}

{
  const monday = currentWeekWindow(new Date('2026-12-07T09:00:00'))
  check(monday.from === '2026-12-07' && monday.to === '2026-12-13', 'on a Monday the window is Mon–Sun')
}

{
  const wednesday = currentWeekWindow(new Date('2026-12-09T09:00:00'))
  check(wednesday.from === '2026-12-09' && wednesday.to === '2026-12-13', 'mid-week the window starts today, ends Sunday')
}

{
  const january = currentWeekWindow(new Date('2027-01-01T09:00:00'))
  check(january.to === '2027-01-03', 'the window crosses a year boundary correctly')
}

console.log(failures === 0 ? '\n✓ All calendar checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
