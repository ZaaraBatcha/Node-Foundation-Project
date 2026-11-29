import { formatDue, sourceLabel } from '../lib/items.js'

export default function TaskItem({ item }) {
  const due = formatDue(item.due)

  return (
    <li className={`item tone-${due.tone}`}>
      <span className="item-title">{item.title}</span>

      <span className="item-meta">
        <span className={`item-due due-${due.tone}`}>{due.text}</span>
        <span className={`source-badge source-${item.source}`}>
          {sourceLabel(item.source)}
        </span>
      </span>
    </li>
  )
}
