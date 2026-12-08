import { formatWhen, sourceLabel } from '../lib/items.js'
import TaskItem from './TaskItem.jsx'

/**
 * The expanded list: one column per label.
 *
 * Undated items are shown here rather than hidden. Compact hides them behind a bar
 * because it has one column and no room to explain the difference; expanded has
 * three, and "no date" is useful information next to everything else.
 */
const COLUMNS = [
  { key: 'urgent', title: 'Urgent', empty: 'Nothing urgent.' },
  { key: 'attention', title: 'Needs attention', empty: 'Nothing waiting.' },
  { key: 'handled', title: 'Handled', empty: 'Nothing done yet.' },
]

const columnFor = (item) => {
  if (item.label === 'urgent') return 'urgent'
  if (item.label === 'handled') return 'handled'
  return 'attention'
}

export default function ExpandedTasks({ items = [], notes = {}, onOpen, onDismiss }) {
  return (
    <div className="columns">
      {COLUMNS.map((column) => {
        const rows = items.filter((item) => columnFor(item) === column.key)

        return (
          <section key={column.key} className={`column column-${column.key}`}>
            <div className="column-head">
              <span>{column.title}</span>
              <strong>{rows.length}</strong>
            </div>

            <div className="column-scroll">
              {rows.length === 0 ? (
                <p className="column-empty">{column.empty}</p>
              ) : (
                <ul className="items">
                  {rows.map((item) => (
                    <TaskItem
                      key={item.id}
                      item={item}
                      hasNote={Boolean(notes[item.id])}
                      onOpen={onOpen}
                      onDismiss={item.source === 'gmail' ? onDismiss : undefined}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
