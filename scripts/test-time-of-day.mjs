// Tests for the time-of-day buckets.
//
//   npm run test:time-of-day
//
import { timeOfDay } from '../src/lib/time-of-day.mjs'

const at = (hours, minutes = 0) => {
  const date = new Date(2026, 11, 7, hours, minutes, 0)
  return timeOfDay(date)
}

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

console.log('Buckets:')

check(at(4, 59) === 'night', '04:59 → night')
check(at(5, 0) === 'dawn', '05:00 → dawn')
check(at(7, 59) === 'dawn', '07:59 → dawn')
check(at(8, 0) === 'day', '08:00 → day')
check(at(16, 59) === 'day', '16:59 → day')
check(at(17, 0) === 'evening', '17:00 → evening')
check(at(19, 29) === 'evening', '19:29 → evening')
check(at(19, 30) === 'night', '19:30 → night')
check(at(23, 59) === 'night', '23:59 → night')
check(at(0, 0) === 'night', '00:00 → night')

console.log(failures === 0 ? '\n✓ All time-of-day checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
