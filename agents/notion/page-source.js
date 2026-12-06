// Reads the checkbox section of a Notion page.
//
// A dashboard page is not a flat list: it is nested inside columns, and it contains
// hundreds of to-dos belonging to other sections and sub-pages. Two rules keep this
// safe:
//
//   1. Only recurse through layout containers (columns, toggles) — never into
//      child pages or child databases, which belong to somebody else.
//   2. Only collect to-dos that follow the named heading inside its own container,
//      stopping at the next heading.
//
// On Zaara's dashboard that means 10 items instead of 285.
//
const { Client } = require('@notionhq/client')

/** Containers that hold layout, not content. Safe to look inside. */
const LAYOUT_TYPES = new Set(['column_list', 'column', 'toggle', 'synced_block'])
const HEADING_TYPES = new Set(['heading_1', 'heading_2', 'heading_3'])

const textOf = (block) => {
  const payload = block?.[block.type] ?? {}
  const rich = payload.rich_text
  return Array.isArray(rich) ? rich.map((part) => part.plain_text).join('') : ''
}

const normalise = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

async function listChildren(notion, blockId) {
  const blocks = []
  let cursor

  do {
    const response = await notion.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
      page_size: 100,
    })
    blocks.push(...response.results)
    cursor = response.has_more ? response.next_cursor : undefined
  } while (cursor)

  return blocks
}

/**
 * Finds the heading and the container it lives in.
 * @returns {{parentId: string, index: number, block: object} | null}
 */
async function findHeading(notion, blockId, targetHeading) {
  const children = await listChildren(notion, blockId)

  for (let index = 0; index < children.length; index += 1) {
    const block = children[index]

    if (HEADING_TYPES.has(block.type) && normalise(textOf(block)) === normalise(targetHeading)) {
      return { parentId: blockId, index, block }
    }
  }

  // Not a direct child — look inside layout containers only.
  for (const block of children) {
    if (!LAYOUT_TYPES.has(block.type) || !block.has_children) continue

    const found = await findHeading(notion, block.id, targetHeading)
    if (found) return found
  }

  return null
}

/**
 * @param {{ token?: string, pageId?: string, heading?: string }} [options]
 * @returns {Promise<Array<{id: string, text: string, checked: boolean}>>}
 */
async function readChecklistSection(options = {}) {
  const token = options.token ?? process.env.NOTION_TOKEN
  const pageId = options.pageId ?? process.env.NOTION_PAGE_ID
  const heading = options.heading ?? process.env.NOTION_PAGE_HEADING ?? 'current general to do'

  if (!options.client && !token) throw new Error('readChecklistSection: missing token')
  if (!pageId) throw new Error('readChecklistSection: missing pageId')

  // Injectable for tests; in the app this is the real client.
  const notion = options.client ?? new Client({ auth: token, logger: () => {} })

  const found = await findHeading(notion, pageId, heading)
  if (!found) {
    throw new Error(`readChecklistSection: no heading matching "${heading}" found on the page`)
  }

  const siblings = await listChildren(notion, found.parentId)

  const items = []
  for (const block of siblings.slice(found.index + 1)) {
    // The section ends at the next heading — everything after belongs to something else.
    if (HEADING_TYPES.has(block.type)) break

    if (block.type !== 'to_do') continue

    const text = textOf(block).trim()
    if (!text) continue

    items.push({ id: block.id, text, checked: Boolean(block.to_do?.checked) })
  }

  return items
}

module.exports = { readChecklistSection, findHeading, LAYOUT_TYPES, HEADING_TYPES }
