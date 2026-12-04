import { formatWhen, sourceLabel } from '../lib/items.js'

export default function TaskItem({ item }) {
  // Events show a time range from start/end; tasks show a due date.
  const due = formatWhen(item)
  const labelSlug = item.label ? item.label.replace(/\s+/g, '-') : null

  return (
    <li className={`item tone-${due.tone}`}>
      <span className="item-title">{item.title}</span>

      <span className="item-meta">
        <span className={`item-due due-${due.tone}`}>{due.text}</span>

        <span className="item-tags">
          {/*
            Reserved space for the label the orchestrator will assign
            (urgent / handled / needs attention). Until then it is an empty
            dashed slot, so rows do not jump when labels arrive.
          */}
          {labelSlug ? (
            <span className={`label-pill label-${labelSlug}`}>{item.label}</span>
          ) : (
            <span className="label-pill label-placeholder" aria-hidden="true" />
          )}

          {/* Which area of life this belongs to — coursework, careers, etc.
              Gmail items have no module, so nothing is rendered for them. */}
          {item.module ? (
            <span className="module-badge" title={item.module}>
              {item.module}
            </span>
          ) : null}

          <span className={`source-badge source-${item.source}`}>
            {sourceLabel(item.source)}
          </span>
        </span>
      </span>
    </li>
  )
}
