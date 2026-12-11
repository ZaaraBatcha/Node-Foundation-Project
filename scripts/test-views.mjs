// Tests for the three window sizes and the chevron's order.
//
//   npm run test:views
//
import { VIEWS, SIZES, toggleSize } from '../src/lib/views.mjs'

let failures = 0
const check = (condition, message) => {
  if (condition) console.log(`  ✓ ${message}`)
  else {
    console.error(`  ✗ ${message}`)
    failures += 1
  }
}

console.log('1. The chevron toggle:')
check(toggleSize('compact') === 'expanded', 'default → expanded')
check(toggleSize('expanded') === 'compact', 'expanded → default')
check(toggleSize('chick') === 'compact', 'from the chick, the toggle opens the default view')

console.log('\n2. Three sizes, largest to smallest:')
check(SIZES.compact.width === 360 && SIZES.compact.height === 540, 'default is 360×540')
check(SIZES.expanded.width === 760 && SIZES.expanded.height === 684, 'expanded is 760×684')
check(SIZES.chick.width === 96 && SIZES.chick.height === 96, 'chick view is 96×96')
check(VIEWS.length === 3, 'exactly three views')

console.log(failures === 0 ? '\n✓ All view checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
