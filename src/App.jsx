import { useCallback, useEffect, useRef, useState } from 'react'
import sample from '../data/sample.json'
import TaskList from './components/TaskList.jsx'
import { sortByDue } from './lib/items.js'
import { messageFor } from './lib/notion-messages.js'

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function App() {
  // null means "nothing has loaded yet" — distinct from "loaded and empty".
  const [items, setItems] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [busy, setBusy] = useState(false)
  // { kind } when something went wrong, or when the database is simply empty.
  const [notice, setNotice] = useState(null)

  // Once real data has arrived, a failed refresh keeps the last good list
  // rather than replacing it with fake rows.
  const hasRealData = useRef(false)
  const started = useRef(false)

  // sample.json stays as the fallback for demos and for running in a plain
  // browser, where there is no Electron bridge.
  const useFallback = useCallback(() => {
    setItems(sortByDue(sample.items))
    setUpdatedAt(new Date())
  }, [])

  const load = useCallback(async () => {
    setBusy(true)

    const getTasks = window.widget?.getTasks
    if (!getTasks) {
      useFallback()
      setBusy(false)
      return
    }

    try {
      const result = await getTasks()

      if (result?.ok) {
        const next = result.items ?? []
        setItems(sortByDue(next))
        setUpdatedAt(new Date())
        hasRealData.current = true
        // An empty database is a successful read, not a failure.
        setNotice(next.length === 0 ? { kind: 'empty' } : null)
      } else {
        console.error('Could not load tasks:', result?.error ?? 'unknown error')
        setNotice({ kind: result?.kind ?? 'unknown' })
        if (!hasRealData.current) useFallback()
      }
    } catch (error) {
      console.error('Could not load tasks:', error)
      setNotice({ kind: 'unknown' })
      if (!hasRealData.current) useFallback()
    } finally {
      setBusy(false)
    }
  }, [useFallback])

  useEffect(() => {
    // Guard: StrictMode runs effects twice in development, and each run would
    // otherwise cost a Notion + Gemini round trip.
    if (started.current) return
    started.current = true
    load()
  }, [load])

  const loading = items === null
  const hasList = Boolean(items?.length)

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
        <p className="updated">
          {loading ? 'Loading…' : `Updated ${formatTime(updatedAt)}`}
        </p>

        {notice && (
          <p className={`notice notice-${notice.kind}`} role="status">
            {messageFor(notice.kind, hasList)}
          </p>
        )}

        {loading ? (
          <p className="empty">Loading your tasks…</p>
        ) : (
          hasList && <TaskList items={items} />
        )}
      </main>

      <footer className="footer">
        <button
          type="button"
          className="refresh"
          onClick={load}
          disabled={busy}
        >
          {busy && !loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </footer>
    </div>
  )
}
