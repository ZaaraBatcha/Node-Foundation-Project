import { useState } from 'react'

/**
 * Dismissed emails, at the bottom of the Reminders tab.
 *
 * Hiding is reversible on purpose: an over-eager dismiss should not silently lose an
 * email forever, and the titles here are the only reminder of what was hidden.
 */
export default function DismissedList({ dismissed = [], onRestore }) {
  const [open, setOpen] = useState(false)

  if (dismissed.length === 0) return null

  return (
    <div className="dismissed">
      <button type="button" className="dismissed-bar" onClick={() => setOpen((value) => !value)}>
        <span>
          <strong>{dismissed.length} hidden from briefing</strong> — not tasks, kept out of the
          counts
        </span>
        <span className="dismissed-action">{open ? 'Hide' : 'Show'}</span>
      </button>

      {open ? (
        <ul className="dismissed-list">
          {dismissed.map((entry) => (
            <li key={entry.id} className="dismissed-item">
              <span className="dismissed-title">{entry.title || 'Untitled'}</span>
              <button
                type="button"
                className="dismissed-restore"
                onClick={() => onRestore(entry.id)}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
