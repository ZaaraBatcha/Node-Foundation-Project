import { useCallback, useEffect, useRef, useState } from 'react'
import sample from '../data/sample.json'
import TaskList from './components/TaskList.jsx'
import { sortItems } from './lib/items.js'
import { messageFor } from './lib/notion-messages.js'
import { mergeRefresh } from './lib/refresh.mjs'

// Gmail is a filtered feed, not a task list. Without a cap it can crowd out the
// things the user actually wrote down.
const GMAIL_LIMIT = 5

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function App() {
  // null means "nothing has loaded yet" — distinct from "loaded and empty".
  const [items, setItems] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [busy, setBusy] = useState(false)
  // One notice per failing source, so "Notion is down" never hides "Gmail is fine".
  const [notices, setNotices] = useState([])
  // Undated items sink to the bottom anyway; hiding them keeps the list glanceable.
  const [showUndated, setShowUndated] = useState(false)
  // Finished work is not something to do next — but hiding it without a count
  // would look like the task vanished.
  const [showHandled, setShowHandled] = useState(false)

  // Once real data has arrived, a failed refresh keeps the last good list
  // rather than replacing it with fake rows.
  const hasRealData = useRef(false)
  const started = useRef(false)

  // sample.json stays as the fallback for demos and for running in a plain
  // browser, where there is no Electron bridge.
  const useFallback = useCallback(() => {
    setItems(sortItems(sample.items))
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

      const notion = result?.notion ?? { ok: false, kind: 'unknown' }
      const gmail = result?.gmail ?? { ok: false, kind: 'unknown' }

      const notionItems = notion.ok ? notion.items ?? [] : []
      const gmailItems = sortItems(gmail.ok ? gmail.items ?? [] : []).slice(0, GMAIL_LIMIT)

      const merged = sortItems([...notionItems, ...gmailItems])

      const failures = []
      if (!notion.ok) failures.push({ source: 'notion', kind: notion.kind ?? 'unknown', error: notion.error })
      if (!gmail.ok) failures.push({ source: 'gmail', kind: gmail.kind ?? 'unknown', error: gmail.error })

      for (const failure of failures) {
        console.error(`Could not load ${failure.source}:`, failure.error ?? failure.kind)
      }

      const everySourceFailed = failures.length === 2

      // Nothing has ever loaded and everything failed: fall back so the window
      // isn't empty, and let the notice explain why.
      if (!hasRealData.current && everySourceFailed) {
        useFallback()
      } else {
        // A failed source keeps its previous rows; a successful one is replaced.
        // Building the list only from successes is what blanked the widget.
        const failedSources = failures.map((failure) => failure.source)
        setItems((previous) =>
          sortItems(mergeRefresh({ previous: previous ?? [], incoming: merged, failedSources })),
        )
        setUpdatedAt(new Date())
      }

      if (merged.length > 0) hasRealData.current = true

      if (merged.length === 0 && failures.length === 0) {
        setNotices([{ source: 'empty', kind: 'empty' }])
      } else {
        setNotices(failures)
      }
    } catch (error) {
      console.error('Could not load tasks:', error)
      setNotices([{ source: 'notion', kind: 'unknown' }])
      if (!hasRealData.current) useFallback()
    } finally {
      setBusy(false)
    }
  }, [useFallback])

  useEffect(() => {
    // Guard: StrictMode runs effects twice in development, and each run would
    // otherwise cost a Notion + Gmail + Gemini round trip.
    if (started.current) return
    started.current = true

    // Paint the last briefing straight away, then refresh behind it. Without a
    // cache this is a no-op and the loading state shows as before.
    const getCached = window.widget?.getCachedTasks

    if (!getCached) {
      load()
      return
    }

    getCached()
      .then((cached) => {
        if (cached?.items?.length) {
          setItems(sortItems(cached.items))
          setUpdatedAt(new Date(cached.savedAt))
          hasRealData.current = true
        }
      })
      .catch((error) => console.warn('Could not read the cached briefing:', error))
      .finally(() => load())
  }, [load])

  const loading = items === null
  const hasList = Boolean(items?.length)

  const undated = (items ?? []).filter((item) => !item.start && !item.due)
  const handled = (items ?? []).filter((item) => item.label === 'handled')

  const visible = (items ?? []).filter(
    (item) => (showUndated || item.start || item.due) && (showHandled || item.label !== 'handled'),
  )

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

        {notices.map((notice) => (
          <p
            key={`${notice.source}-${notice.kind}`}
            className={`notice notice-${notice.source === 'empty' ? 'empty' : notice.kind}`}
            role="status"
          >
            {messageFor(notice.kind, hasList, notice.source)}
          </p>
        ))}

        {loading ? (
          <p className="empty">Loading your tasks…</p>
        ) : (
          <TaskList items={visible} />
        )}
      </main>

      <footer className="footer">
        {(undated.length > 0 || handled.length > 0) && (
          <div className="hidden-toggles">
            {undated.length > 0 && (
              <button
                type="button"
                className="undated-toggle"
                onClick={() => setShowUndated((value) => !value)}
              >
                {showUndated ? 'Hide undated' : `${undated.length} undated`}
              </button>
            )}
            {handled.length > 0 && (
              <button
                type="button"
                className="undated-toggle"
                onClick={() => setShowHandled((value) => !value)}
              >
                {showHandled ? 'Hide handled' : `${handled.length} handled`}
              </button>
            )}
          </div>
        )}
        <button type="button" className="refresh" onClick={load} disabled={busy}>
          {busy && !loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </footer>
    </div>
  )
}
