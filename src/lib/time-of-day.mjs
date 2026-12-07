// Which sky to show, based on the clock.
//
// Four buckets rather than five: "morning" and "afternoon" looked identical, so a
// separate afternoon state was a state nobody could see.
//
//   dawn     05:00 – 07:59
//   day      08:00 – 16:59
//   evening  17:00 – 19:29
//   night    19:30 – 04:59
//

/** Minutes since midnight, for readable comparisons. */
const minutes = (date) => date.getHours() * 60 + date.getMinutes()

export const BUCKETS = {
  dawn: [5 * 60, 8 * 60],
  day: [8 * 60, 17 * 60],
  evening: [17 * 60, 19 * 60 + 30],
  night: [19 * 60 + 30, 24 * 60],
}

/**
 * @param {Date} [date]
 * @returns {'dawn'|'day'|'evening'|'night'}
 */
export function timeOfDay(date = new Date()) {
  const now = minutes(date)

  if (now < BUCKETS.dawn[0]) return 'night' // 00:00 – 04:59
  if (now < BUCKETS.dawn[1]) return 'dawn'
  if (now < BUCKETS.day[1]) return 'day'
  if (now < BUCKETS.evening[1]) return 'evening'
  return 'night'
}
