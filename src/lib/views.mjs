// The three window sizes and the order the chevron walks through them.
//
// Keeping the order in one place means the button, the keyboard shortcut and the
// tests cannot disagree about what "next" is.

export const VIEWS = ['compact', 'expanded', 'chick']

// Keep the numbers in sync with electron/main.js — the page needs them because it
// animates the widget between sizes inside a transparent window.
export const SIZES = {
  compact: { width: 360, height: 540 },
  expanded: { width: 760, height: 684 },
  chick: { width: 96, height: 96 },
}

/**
 * The chevron's job: default ↔ expanded. Chick view is entered with its own button,
 * so the chevron never takes you somewhere you did not ask for.
 */
export function toggleSize(view) {
  if (view === 'expanded') return 'compact'
  if (view === 'chick') return 'compact'
  return 'expanded'
}
