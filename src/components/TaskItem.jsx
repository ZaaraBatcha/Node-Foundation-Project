import { formatWhen, sourceLabel } from '../lib/items.js'

export default function TaskItem({ item }) {
  // Events show a time range from start/end; tasks show a due date.
  const due = formatWhen(item)
  const labelSlug = item.label ? item.label.replace(/\s+/g, '-') : null

  return (
    <li className={`item tone-${due.tone}${item.leaving ? ' item-leaving' : ''}`}>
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

          <span className={`source-badge source-${item.source}`}>
            {sourceLabel(item.source)}
          </span>
        </span>
      </span>

      {/* Why the label says what it says. Shown on hover — native title tooltips
          need the window focused, which an always-on-top widget usually is not. */}
      {item.reason ? <span className="item-reason">{item.reason}</span> : null}
    </li>
  )
}
