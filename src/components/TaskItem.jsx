import { formatWhen, sourceLabel } from '../lib/items.js'

/**
 * One row. The date is deliberately not shown here — the line under the title is the
 * agent's reason, and the actual date lives in the popup. If there is no reason, the
 * relative date fills in so the line is never empty.
 */
export default function TaskItem({ item, hasNote = false, onOpen, showLabel = true }) {
  const due = formatWhen(item)
  const labelSlug = item.label ? item.label.replace(/\s+/g, '-') : null
  const reason = item.reason || due.text

  return (
    <li
      className={`item tone-${due.tone}${item.leaving ? ' item-leaving' : ''}${
        onOpen ? ' item-openable' : ''
      }${item.label === 'handled' ? ' item-handled' : ''}`}
      onClick={onOpen ? () => onOpen(item) : undefined}
      onKeyDown={
        onOpen
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onOpen(item)
              }
            }
          : undefined
      }
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
    >
      <span className="item-title">{item.title}</span>

      <span className="item-meta">
        <span className="item-why" title={reason}>
          {reason}
        </span>

        <span className="item-tags">
          {/* The column already says urgent/attention/handled, so the pill is only
              useful in the compact list. The popup always shows it. */}
          {showLabel && labelSlug ? (
            <span className={`label-pill label-${labelSlug}`}>
              {item.label === 'needs attention' ? 'attention' : item.label}
            </span>
          ) : null}

          {item.module ? (
            <span className="module-badge" title={item.module}>
              {item.module}
            </span>
          ) : null}

          {/* A note exists on this row. Shown as a dot rather than text. */}
          {hasNote ? <span className="note-dot" title="Has a note" /> : null}

          <span className={`source-badge source-${item.source}`}>{sourceLabel(item.source)}</span>
        </span>
      </span>
    </li>
  )
}
