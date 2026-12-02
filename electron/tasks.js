// Builds the task list the widget displays.
//
// Kept out of main.js so it can be run and tested from plain Node, without
// launching Electron.
//
const { readNotionTasks } = require('../agents/notion/source')
const { extractNotionItems } = require('../agents/notion')

/** The agent's item shape. Missing values are "" by contract. */
const EMPTY = ''

function fromSource(task) {
  return {
    id: task.id,
    title: task.title ?? EMPTY,
    due: task.due ?? EMPTY,
    status: task.status ?? EMPTY,
    module: task.module ?? EMPTY,
    source: 'notion',
  }
}

/**
 * The agent is asked to copy every task across unchanged. When it doesn't, the
 * page should still get correct data — so compare and, on any mismatch, use the
 * rows we already have instead. The reason is logged, never shown as broken UI.
 *
 * @returns {{ items: Array<object>, used: 'agent'|'source', reason?: string }}
 */
function verifyAgentOutput(tasks, items) {
  if (items.length !== tasks.length) {
    return { used: 'source', reason: `agent returned ${items.length} of ${tasks.length} tasks` }
  }

  const byId = new Map(items.map((item) => [item.id, item]))

  for (const task of tasks) {
    const item = byId.get(task.id)
    if (!item) return { used: 'source', reason: `agent dropped task ${task.id}` }
    if (item.title !== (task.title ?? EMPTY)) {
      return { used: 'source', reason: `agent changed the title of ${task.id}` }
    }
  }

  return { used: 'agent', items }
}

/**
 * Read Notion, run the agent, and return display items.
 * Throws with a readable message when the data cannot be produced at all.
 */
async function getTasks({ token, databaseId, model } = {}) {
  const notionToken = token ?? process.env.NOTION_TOKEN
  const notionDatabaseId = databaseId ?? process.env.NOTION_DB_ID

  if (!notionToken || !notionDatabaseId) {
    throw new Error('Notion credentials are missing — check NOTION_TOKEN and NOTION_DB_ID in .env')
  }

  const tasks = await readNotionTasks({ token: notionToken, databaseId: notionDatabaseId })

  if (tasks.length === 0) return []

  const { items } = await extractNotionItems(tasks, { model })
  const checked = verifyAgentOutput(tasks, items)

  if (checked.used === 'source') {
    console.warn(`[tasks] Falling back to source rows — ${checked.reason}`)
    return tasks.map(fromSource)
  }

  return checked.items
}

module.exports = { getTasks, verifyAgentOutput, fromSource }
