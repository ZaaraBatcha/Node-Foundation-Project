// Reads tasks from the Notion database and returns them as plain, flat objects.
//
// This is deliberately dumb: it does no interpretation, no filtering and no
// sorting. Its only job is turning Notion's typed property wrappers into the
// simple shape an agent (or the widget) can reason about.
//
const { Client } = require('@notionhq/client')

const plainText = (richText = []) => richText.map((t) => t.plain_text).join('')

// A Notion property is always a typed wrapper, never a bare value.
function readProperty(property) {
  if (!property) return null

  switch (property.type) {
    case 'title':
      return plainText(property.title)
    case 'rich_text':
      return plainText(property.rich_text)
    case 'select':
      return property.select?.name ?? null
    case 'status':
      return property.status?.name ?? null
    case 'multi_select':
      return property.multi_select.map((option) => option.name).join(', ') || null
    case 'date':
      return property.date?.start ?? null
    default:
      return null
  }
}

// Notion page -> flat task. Dates are cut to YYYY-MM-DD because Notion may
// include a time and offset, which nothing downstream needs.
function toRawTask(page) {
  const props = page.properties
  const due = readProperty(props.Due)

  return {
    id: page.id,
    title: readProperty(props.Name) ?? '',
    due: due ? due.slice(0, 10) : null,
    status: readProperty(props.Status),
    module: readProperty(props.Module),
  }
}

/**
 * Read every row from the tasks database.
 *
 * Since API version 2025-09-03 a database is a container and the rows live in a
 * data source, so this retrieves the database first, then queries its data source.
 */
async function readNotionTasks({ token, databaseId, pageSize = 100 } = {}) {
  if (!token) throw new Error('readNotionTasks: missing token')
  if (!databaseId) throw new Error('readNotionTasks: missing databaseId')

  const notion = new Client({ auth: token, logger: () => {} })

  const database = await notion.databases.retrieve({ database_id: databaseId })
  const dataSourceId = database.data_sources?.[0]?.id

  if (!dataSourceId) throw new Error('readNotionTasks: no data source on this database')

  const response = await notion.dataSources.query({
    data_source_id: dataSourceId,
    page_size: pageSize,
  })

  return response.results.map(toRawTask)
}

module.exports = { readNotionTasks, toRawTask, readProperty }
