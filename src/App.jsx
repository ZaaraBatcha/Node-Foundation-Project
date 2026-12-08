import { useCallback, useEffect, useRef, useState } from 'react'
import sample from '../data/sample.json'
import TaskList from './components/TaskList.jsx'
import { sortItems } from './lib/items.js'
import { messageFor } from './lib/notion-messages.js'
import { mergeRefresh } from './lib/refresh.mjs'
import { dedupeItems } from './lib/dedupe.mjs'
import WindowScene, { weatherFor } from './components/WindowScene.jsx'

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
  // Seconds since the refresh started. A spinner alone looks frozen; a number that
  // moves says "still working" without promising a duration.
  const [busySeconds, setBusySeconds] = useState(0)
  // One notice per failing source, so "Notion is down" never hides "Gmail is fine".
  const [notices, setNotices] = useState([])
  // One bar for everything that is hidden by default: undated rows and finished ones.
  const [showHidden, setShowHidden] = useState(false)

  // Rows that just left the visible list animate away instead of vanishing.
  const [leaving, setLeaving] = useState([])
  const previousVisible = useRef(null)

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

      const page = result?.page ?? { ok: true, items: [] }
      const calendar = result?.calendar ?? { ok: true, items: [] }

      const notionItems = notion.ok ? notion.items ?? [] : []
      const gmailItems = sortItems(gmail.ok ? gmail.items ?? [] : []).slice(0, GMAIL_LIMIT)
      const pageItems = page.ok ? page.items ?? [] : []
      const calendarItems = calendar.ok ? calendar.items ?? [] : []

      // Same task in two places shows once; the database row is preferred because it
      // carries dates, status and module.
      const merged = sortItems(
        dedupeItems([...notionItems, ...gmailItems, ...pageItems, ...calendarItems]),
      )

      const failures = []
      if (!notion.ok) failures.push({ source: 'notion', kind: notion.kind ?? 'unknown', error: notion.error })
      if (!gmail.ok) failures.push({ source: 'gmail', kind: gmail.kind ?? 'unknown', error: gmail.error })
      if (!page.ok) failures.push({ source: 'notion-page', kind: page.kind ?? 'unknown', error: page.error })
      if (!calendar.ok) failures.push({ source: 'calendar', kind: calendar.kind ?? 'unknown', error: calendar.error })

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

      // Any row that was on screen and is no longer in the visible list gets a
      // moment to slide away. Triggering on "is it handled?" was too narrow: a row
      // can also leave because it was deleted, dated, or the filter changed — and
      // silently blinking out is the confusing part, not the reason.
      const stillVisible = merged.filter((item) => {
        const hiddenUndated = !item.start && !item.due && item.source !== 'notion-page'
        return !hiddenUndated && item.label !== 'handled'
      })

      const before = previousVisible.current
      if (before && before.length > 0) {
        const stillVisibleIds = new Set(stillVisible.map((item) => item.id))
        const gone = before.filter((item) => !stillVisibleIds.has(item.id))
        if (gone.length > 0) {
          setLeaving(gone.map((item) => ({ ...item, leaving: true })))
          setTimeout(() => setLeaving([]), 320)
        }
      }
      previousVisible.current = stillVisible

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

  // Count up while a refresh is in flight. Cleared when it ends, so the label is
  // never left showing a stale number.
  useEffect(() => {
    if (!busy) {
      setBusySeconds(0)
      return undefined
    }

    const started = Date.now()
    const id = window.setInterval(() => {
      setBusySeconds(Math.floor((Date.now() - started) / 1000))
    }, 500)

    return () => window.clearInterval(id)
  }, [busy])

  // Quick-capture items are usually undated by nature and are the list the user is
  // actively working from, so they are never hidden behind the undated toggle.
  const isUndated = (item) => !item.start && !item.due && item.source !== 'notion-page'

  const undated = (items ?? []).filter(isUndated)
  const handled = (items ?? []).filter((item) => item.label === 'handled')

  const isHidden = (item) => isUndated(item) || item.label === 'handled'

  const hidden = (items ?? []).filter(isHidden)
  // The bar divides the two lists: visible rows above it, revealed rows below it.
  // It never moves out from under the visible list.
  const visible = (items ?? []).filter((item) => !isHidden(item))
  // Leaving rows stay in place (sorted with the rest) while they animate out.
  const shown = leaving.length > 0 ? sortItems([...visible, ...leaving]) : visible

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
        <WindowScene weather={weatherFor(items ?? [])} />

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

        {/* Only this column scrolls: the window and the footer stay put. */}
        <div className="list-scroll">
          {loading ? (
            <p className="empty">Loading your tasks…</p>
          ) : (
            <TaskList items={shown} />
          )}

          {!loading && hidden.length > 0 && (
            <>
              <button
                type="button"
                className="hidden-bar"
                onClick={() => setShowHidden((value) => !value)}
              >
                <span className="hidden-arrow">{showHidden ? '▾' : '▸'}</span>
                <span className="hidden-label">
                  {showHidden ? 'Hide' : 'Show'} {hidden.length} hidden
                </span>
                <span className="hidden-detail">
                  {undated.length} undated · {handled.length} handled
                </span>
              </button>

              {showHidden && <TaskList items={hidden} />}
            </>
          )}
        </div>
      </main>

      <footer className="footer">

        <button type="button" className="refresh" onClick={load} disabled={busy}>
          {busy && !loading
            ? busySeconds > 0
              ? `Refreshing… ${busySeconds}s`
              : 'Refreshing…'
            : 'Refresh'}
        </button>
      </footer>
    </div>
  )
}
