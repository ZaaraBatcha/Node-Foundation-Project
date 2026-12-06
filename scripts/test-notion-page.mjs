// Tests the page reader's section filtering (SCRUM-A).
//
//   npm run test:notion-page
//
// The real page has 285 to-dos across many sections and sub-pages. These tests use a
// fake block tree to prove only the right ones are collected — and that sub-pages are
// never opened.
//
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { readChecklistSection } = require('../agents/notion/page-source.js')

const todo = (id, text, checked = false) => ({
  id,
  type: 'to_do',
  has_children: false,
  to_do: { rich_text: [{ plain_text: text }], checked },
})
const heading = (id, text, type = 'heading_3') => ({
  id,
  type,
  has_children: false,
  [type]: { rich_text: [{ plain_text: text }] },
})
const paragraph = (id, text = '') => ({ id, type: 'paragraph', has_children: false, paragraph: { rich_text: [{ plain_text: text }] } })
const column = (id, hasChildren = true) => ({ id, type: 'column', has_children: hasChildren })

const fakeClient = (tree) => ({
  requests: [],
  blocks: {
    children: {
      list: async ({ block_id }) => {
        if (!(block_id in tree)) throw new Error(`unexpected read of block ${block_id} (sub-pages must not be opened)`)
        return { results: tree[block_id], has_more: false }
      },
    },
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

console.log('Section filtering:')

// page → column_list → column[ heading, 2 todos, paragraph, heading2, 1 todo ]
{
  const tree = {
    page: [{ id: 'cl', type: 'column_list', has_children: true }],
    cl: [column('col')],
    col: [
      paragraph('p1', 'some earlier content'),
      heading('h1', 'current general to do'),
      todo('t1', 'first', true),
      todo('t2', 'second'),
      paragraph('p2'),
      heading('h2', 'other section'),
      todo('t3', 'after the section'),
    ],
  }

  const items = await readChecklistSection({ client: fakeClient(tree), pageId: 'page', heading: 'current general to do' })
  check(items.length === 2, `only the section's items (got ${items.length})`)
  check(items[0].id === 't1' && items[0].checked === true, 'checked state is carried through')
  check(items[1].id === 't2', 'order matches the page')
}

console.log('\nHeading matching:')

{
  const tree = {
    page: [heading('h1', 'Current General To Do')],
    // heading at page level; siblings after it
  }
  tree.page = [heading('h1', 'Current   General To Do'), todo('t1', 'x'), todo('t2', 'y')]
  const items = await readChecklistSection({ client: fakeClient(tree), pageId: 'page', heading: 'current general to do' })
  check(items.length === 2, 'case and extra spaces are ignored when matching the heading')
}

{
  const tree = { page: [heading('h1', 'something else'), todo('t1', 'x')] }
  let threw = false
  try {
    await readChecklistSection({ client: fakeClient(tree), pageId: 'page', heading: 'current general to do' })
  } catch (error) {
    threw = /no heading matching/.test(error.message)
  }
  check(threw, 'missing heading is a clear error, not an empty list')
}

console.log('\nSub-pages are never opened:')

{
  const tree = {
    page: [
      { id: 'childpage', type: 'child_page', has_children: true, child_page: { title: 'a sub-page' } },
      { id: 'childdb', type: 'child_database', has_children: true, child_database: { title: 'a database' } },
      heading('h1', 'current general to do'),
      todo('t1', 'only this one'),
    ],
  }
  // fakeClient throws if asked to read 'childpage' or 'childdb'
  const items = await readChecklistSection({ client: fakeClient(tree), pageId: 'page', heading: 'current general to do' })
  check(items.length === 1, 'child pages and databases are not traversed')
}

console.log('\nLayout containers:')

{
  const tree = {
    page: [{ id: 'cl', type: 'column_list', has_children: true }],
    cl: [column('c1'), column('c2')],
    c1: [heading('h1', 'current general to do'), todo('t1', 'a')],
    c2: [todo('t2', 'a to-do in another column'), heading('h2', 'elsewhere')],
  }
  const items = await readChecklistSection({ client: fakeClient(tree), pageId: 'page', heading: 'current general to do' })
  check(items.length === 1 && items[0].id === 't1', `other columns are not included (got ${items.length})`)
}

console.log(failures === 0 ? '\n✓ All page-reader checks passed' : `\n✗ ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
