import TaskItem from './TaskItem.jsx'

/**
 * Presentational list. It only knows about the `items` prop, so the same
 * component can render sample data now and real Notion/Gmail data later.
 */
export default function TaskList({ items, notes = {}, onOpen, onDismiss }) {
  if (!items || items.length === 0) {
    return <p className="empty">Nothing due</p>
  }

  return (
    <ul className="items">
      {items.map((item) => (
        <TaskItem
          key={item.id}
          item={item}
          hasNote={Boolean(notes[item.id])}
          onOpen={onOpen}
          onDismiss={item.source === 'gmail' ? onDismiss : undefined}
        />
      ))}
    </ul>
  )
}
