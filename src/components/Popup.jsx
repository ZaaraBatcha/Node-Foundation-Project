import { useEffect, useRef, useState } from 'react'
import { formatWhen, sourceLabel } from '../lib/items.js'

/**
 * The one popup the widget uses.
 *
 * Two modes, same shell:
 *   item      — details the card cannot show, plus a note
 *   reminder  — a single text field for a new free-standing reminder
 *
 * The textarea is the only editable field in the whole app: the note area is local,
 * and nothing here writes to Notion or Gmail.
 */
export default function Popup({ item = null, initialNote = '', onSaveNote, onAddReminder, onClose }) {
  const isReminder = !item
  const [text, setText] = useState(initialNote)
  const areaRef = useRef(null)

  useEffect(() => {
    areaRef.current?.focus()
    // Put the caret at the end, not at character zero.
    const length = areaRef.current?.value.length ?? 0
    areaRef.current?.setSelectionRange?.(length, length)
  }, [])

  const submit = () => {
    if (isReminder) onAddReminder(text)
    else onSaveNote(text)
  }

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      if (!isReminder || text.trim()) submit()
    }
  }

  const when = item ? formatWhen(item).text : ''

  return (
    <div className="popup-backdrop" onMouseDown={onClose} role="presentation">
      <div
        className="popup"
        role="dialog"
        aria-modal="true"
        aria-label={isReminder ? 'New reminder' : item.title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="popup-head">
          {isReminder ? (
            <span className="source-badge">Reminder</span>
          ) : (
            <span className={`source-badge source-${item.source}`}>{sourceLabel(item.source)}</span>
          )}
          <button type="button" className="popup-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="popup-body">
          <h3 className="popup-title">{isReminder ? 'New reminder' : item.title}</h3>

          {!isReminder && item.reason ? <p className="popup-reason">{item.reason}</p> : null}

          {!isReminder ? (
            <dl className="popup-fields">
              <dt>Label</dt>
              <dd>
                <span
                  className={`label-pill label-${(item.label ?? 'attention').replace(/\s+/g, '-')}`}
                >
                  {item.label === 'needs attention' ? 'attention' : (item.label ?? 'unlabelled')}
                </span>
              </dd>
              <dt>When</dt>
              <dd>{when}</dd>
              <dt>Module</dt>
              <dd>{item.module || '—'}</dd>
              <dt>Status</dt>
              <dd>{item.status || '—'}</dd>
            </dl>
          ) : null}

          <textarea
            ref={areaRef}
            className="popup-note"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={
              isReminder ? 'Write anything worth remembering.' : 'Add a note for this task…'
            }
            maxLength={isReminder ? 200 : 500}
          />

          <div className="popup-actions">
            <button type="button" className="refresh" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="refresh popup-primary"
              onClick={submit}
              disabled={isReminder && text.trim() === ''}
            >
              {isReminder ? 'Add reminder' : 'Save note'}
            </button>
          </div>

          {/* The reminder popup needs no explanation line; the note popup keeps the
              keyboard hint. */}
          {isReminder ? null : (
            <p className="popup-hint">Stored on this Mac · ⌘↵ saves · Esc closes</p>
          )}
        </div>
      </div>
    </div>
  )
}
