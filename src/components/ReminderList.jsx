import { reminderAge, sortReminders } from '../lib/reminders.mjs'

/**
 * The Reminders tab. Local-only data: checking one is the only "done" in the app
 * that the widget itself owns, which is why it is a checkbox and not a Notion write.
 */
export default function ReminderList({ reminders, onToggle, onRemove }) {
  const sorted = sortReminders(reminders)

  if (sorted.length === 0) {
    return (
      <p className="reminders-empty">
        No reminders yet. Press <strong>＋ Add reminder</strong> to write one — it stays on this
        Mac, and nothing is written to Notion.
      </p>
    )
  }

  return (
    <ul className="reminders">
      {sorted.map((reminder) => (
        <li key={reminder.id} className={`reminder${reminder.done ? ' reminder-done' : ''}`}>
          <button
            type="button"
            className="reminder-check"
            aria-label={reminder.done ? 'Mark as not done' : 'Mark as done'}
            aria-pressed={Boolean(reminder.done)}
            onClick={() => onToggle(reminder.id)}
          />

          <span className="reminder-text">{reminder.text}</span>
          <span className="reminder-when">{reminderAge(reminder.createdAt)}</span>

          <button
            type="button"
            className="reminder-delete"
            title="Delete reminder"
            aria-label="Delete reminder"
            onClick={() => onRemove(reminder.id)}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  )
}
