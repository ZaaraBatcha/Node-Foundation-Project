import { useState } from 'react'
import sample from '../data/sample.json'
import TaskList from './components/TaskList.jsx'
import { sortByDue } from './lib/items.js'

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function App() {
  // Hardcoded for now. A later ticket replaces this with data from the main
  // process (Notion + Gmail). TaskList does not change when that happens.
  const [items, setItems] = useState(() => sortByDue(sample.items))
  const [updatedAt, setUpdatedAt] = useState(() => new Date())

  function refresh() {
    // Nothing is fetched yet, so this re-reads the hardcoded data and
    // updates the timestamp. It becomes a real fetch in a later ticket.
    setItems(sortByDue(sample.items))
    setUpdatedAt(new Date())
  }

  return (
    <div className="widget">
      {/* Frameless window: this strip is the drag handle */}
      <header className="titlebar">
        <span className="title">Briefing</span>
        <button
          type="button"
          className="close"
          title="Close"
          onClick={() => window.widget?.close()}
        >
          ×
        </button>
      </header>

      <main className="content">
        <p className="updated">Updated {formatTime(updatedAt)}</p>
        <TaskList items={items} />
      </main>

      <footer className="footer">
        <button type="button" className="refresh" onClick={refresh}>
          Refresh
        </button>
      </footer>
    </div>
  )
}
