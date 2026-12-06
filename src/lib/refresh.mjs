// What to show after a refresh.
//
// The subtle bug this exists to prevent: building the list only from the sources
// that succeeded means a failed refresh replaces the list with an empty array. The
// widget went blank while the notice claimed the last list was still on screen.
//
// Pure and separate from React so it can be tested.
//

/**
 * @param {object} input
 * @param {Array<object>} [input.previous] items currently on screen
 * @param {Array<object>} input.incoming items from the sources that succeeded
 * @param {Array<'notion'|'gmail'>} input.failedSources sources that returned an error
 * @returns {Array<object>} incoming items plus the previous rows of failed sources
 */
export function mergeRefresh({ previous = [], incoming, failedSources }) {
  if (!failedSources || failedSources.length === 0) return incoming

  // Keep the rows from whichever sources failed — those are the "last list" the
  // notice refers to. Sources that succeeded are replaced by their new data.
  const stale = previous.filter((item) => failedSources.includes(item.source))

  return [...incoming, ...stale]
}
