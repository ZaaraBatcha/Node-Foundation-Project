import { useState } from 'react'
import { formatWhen, sourceLabel } from '../lib/items.js'

export default function TaskItem({ item, hasNote = false, onOpen, onDismiss }) {
  // The fade happens on the row itself, before the parent removes it. Doing it the
  // other way round (remove, then animate) needs a copy of the row to animate.
  const [dismissing, setDismissing] = useState(false)

  // Events show a time range from start/end; tasks show a due date.
  const due = formatWhen(item)
  const labelSlug = item.label ? item.label.replace(/\s+/g, '-') : null

  const dismiss = (event) => {
    event.stopPropagation()
    if (dismissing) return
    setDismissing(true)
    window.setTimeout(() => onDismiss?.(item), 280)
  }

  return (
    <li
      className={`item tone-${due.tone}${item.leaving ? ' item-leaving' : ''}${onOpen ? ' item-openable' : ''}${onDismiss ? ' item-with-x' : ''}${dismissing ? ' item-dismissing' : ''}`}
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
        <span className={`item-due due-${due.tone}`}>{due.text}</span>

        <span className="item-tags">
          {/* The orchestrator's judgement. The reason is the evidence for it, so it
              lives in the tooltip rather than taking a second line at 320px. */}
          {labelSlug ? (
            <span className={`label-pill label-${labelSlug}`}>
              {item.label === 'needs attention' ? 'attention' : item.label}
            </span>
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

          {/* A note exists on this row. Shown as a dot rather than text, so the
              meta line stays short in the compact window too. */}
          {hasNote ? <span className="note-dot" title="Has a note" /> : null}

          <span className={`source-badge source-${item.source}`}>
            {sourceLabel(item.source)}
          </span>
        </span>
      </span>

      {/* Why the label says what it says. Shown on hover — native title tooltips
          need the window focused, which an always-on-top widget usually is not. */}
      {item.reason ? <span className="item-reason">{item.reason}</span> : null}

      {/* Only emails get this: a briefing shows arrivals, and some are not tasks.
          A Notion row is a real task, so it is not dismissable by accident. */}
      {onDismiss ? (
        <button
          type="button"
          className="item-x"
          aria-label={`Hide “${item.title}” from the briefing`}
          title="Hide from briefing"
          onClick={dismiss}
        >
          ×
        </button>
      ) : null}
    </li>
  )
}
