import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import sample from '../data/sample.json'
import TaskList from './components/TaskList.jsx'
import { sortItems } from './lib/items.js'
import { messageFor } from './lib/notion-messages.js'
import { mergeRefresh } from './lib/refresh.mjs'
import { dedupeItems } from './lib/dedupe.mjs'
import WindowScene, { weatherFor } from './components/WindowScene.jsx'
import ExpandedTasks from './components/ExpandedTasks.jsx'
import ReminderList from './components/ReminderList.jsx'
import Popup from './components/Popup.jsx'
import { withoutDismissed, asHandledRows } from './lib/dismissals.mjs'

// Gmail is a filtered feed, not a task list. Without a cap it can crowd out the
// things the user actually wrote down.
const GMAIL_LIMIT = 5

// Keep in sync with WINDOW_SIZE / EXPANDED_SIZE in electron/main.js. The page needs
// both sizes because it animates the widget between them inside the (transparent)
// window.
const COMPACT_SIZE = { width: 360, height: 540 }
const EXPANDED_SIZE = { width: 760, height: 684 }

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

  // Expanded window: three columns and the Reminders tab. The window size itself is
  // owned by the main process; this mirrors it for layout.
  const [expanded, setExpanded] = useState(false)
  const [tab, setTab] = useState('tasks')

  // Local-only data: notes attached to items, and free-standing reminders.
  const [notes, setNotes] = useState({})
  const [reminders, setReminders] = useState([])
  const [dismissed, setDismissed] = useState([])
  const [purged, setPurged] = useState([])

  // { kind: 'note', item } | { kind: 'new-reminder' } | null
  const [popup, setPopup] = useState(null)

  // True while the window is being resized: decorative animation is paused so the
  // frames go to layout instead of drifting clouds.
  const [resizing, setResizing] = useState(false)

  // { width, height } while the widget is growing/shrinking; null at rest.
  const [zoom, setZoom] = useState(null)
  const animating = useRef(false)
  // One notice per failing source, so "Notion is down" never hides "Gmail is fine".
  const [notices, setNotices] = useState([])
  // One bar for handled rows. Undated rows are not hidden — they sort to the bottom.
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
      const stillVisible = merged.filter((item) => item.label !== 'handled')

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

  const applyLocalState = useCallback((state) => {
    if (!state) return
    setNotes(state.itemNotes ?? {})
    setReminders(state.reminders ?? [])
    setDismissed(state.dismissed ?? [])
    setPurged(state.purged ?? [])
  }, [])

  // Notes and the remembered window size come from the main process on launch.
  useEffect(() => {
    const getNotes = window.widget?.getNotes
    if (!getNotes) return

    getNotes()
      .then((state) => {
        // The widget always opens compact; expanding is a deliberate action.
        applyLocalState(state)
      })
      .catch((error) => console.warn('Could not read notes:', error))
  }, [applyLocalState])

  // A painted frame between phases. requestAnimationFrame is paused for an occluded
  // window, which would leave the sequence stuck half-expanded; a timer always runs,
  // and 40ms is enough for the browser to paint a style change.
  const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 40))

  const toggleExpanded = useCallback(async () => {
    // One animation at a time: a second click mid-flight would fight the first.
    if (animating.current) return
    animating.current = true

    const bridge = window.widget?.setExpanded

    // Browser preview / no bridge: just switch layouts.
    if (!bridge) {
      setExpanded((current) => !current)
      animating.current = false
      return
    }

    setResizing(true)

    try {
      if (!expanded) {
        // Pin the widget centred at its current pixel size *without* a transition,
        // then enable transitions on the next frame. The pixel size has to land
        // before the window grows: otherwise the transition records a percentage
        // start value, which re-resolves and animates the wrong way.
        flushSync(() => setZoom({ ...COMPACT_SIZE, animate: false }))
        await nextFrame()
        flushSync(() => setZoom({ ...COMPACT_SIZE, animate: true }))
        await nextFrame()

        await bridge(true)
        await nextFrame()

        // Grow from a known 360×540, switching layout in the same paint.
        flushSync(() => {
          setExpanded(true)
          setZoom({ ...EXPANDED_SIZE, animate: true })
        })

        await new Promise((resolve) => setTimeout(resolve, 380))
      } else {
        // Shrink first; the window follows once the widget is small again.
        flushSync(() => setZoom({ ...EXPANDED_SIZE, animate: false }))
        await nextFrame()
        flushSync(() => setZoom({ ...EXPANDED_SIZE, animate: true }))
        await nextFrame()

        flushSync(() => setZoom({ ...COMPACT_SIZE, animate: true }))
        await new Promise((resolve) => setTimeout(resolve, 380))

        // Commit the compact layout before the window shrinks, or the three-column
        // layout is briefly drawn inside the small window.
        flushSync(() => setExpanded(false))
        await bridge(false)
      }
    } catch (error) {
      console.warn('Could not resize the window:', error)
      setExpanded(!expanded)
    } finally {
      setZoom(null)
      setResizing(false)
      animating.current = false
    }
  }, [expanded])

  // ⌘E asks the main process to resize; Esc closes whatever popup is open.
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'e') {
        event.preventDefault()
        toggleExpanded()
      } else if (event.key === 'Escape') {
        setPopup(null)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleExpanded])

  const saveItemNote = useCallback(
    async (text) => {
      if (popup?.kind !== 'note') return
      const state = await window.widget?.saveNote?.(popup.item.id, text)
      applyLocalState(state)
      setPopup(null)
    },
    [popup, applyLocalState],
  )

  const addReminder = useCallback(
    async (text) => {
      const state = await window.widget?.addReminder?.(text)
      applyLocalState(state)
      setPopup(null)
      setTab('reminders')
    },
    [applyLocalState],
  )

  const toggleReminder = useCallback(
    async (id) => {
      applyLocalState(await window.widget?.toggleReminder?.(id))
    },
    [applyLocalState],
  )

  const removeReminder = useCallback(
    async (id) => {
      applyLocalState(await window.widget?.removeReminder?.(id))
    },
    [applyLocalState],
  )

  // Emails only: the row's × sends id/title/source so the Reminders tab can show
  // what was hidden and offer it back.
  const dismissItem = useCallback(
    async (item) => {
      applyLocalState(
        await window.widget?.dismissItem?.({
          id: item.id,
          title: item.title,
          source: item.source,
        }),
      )
    },
    [applyLocalState],
  )

  const restoreItem = useCallback(
    async (id) => {
      applyLocalState(await window.widget?.restoreItem?.(id))
      setPopup(null)
    },
    [applyLocalState],
  )

  // Delete lives in the popup now: the row's × was too easy to hit, and a deleted
  // email belongs with handled, not in a list of its own.
  // Permanent: the id is filtered before the list is built, so a refresh cannot
  // bring the task back even though the source still contains it.
  const purgeItem = useCallback(async () => {
    if (popup?.kind !== 'note') return

    applyLocalState(await window.widget?.purgeItem?.(popup.item.id))
    setPopup(null)
  }, [popup, applyLocalState])

  const deleteItem = useCallback(async () => {
    if (popup?.kind !== 'note') return

    applyLocalState(
      await window.widget?.dismissItem?.({
        id: popup.item.id,
        title: popup.item.title,
        source: popup.item.source,
      }),
    )
    setPopup(null)
  }, [popup, applyLocalState])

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

  // Deleted items re-enter as handled rows, so they are visible (greyed, struck) in
  // the Handled column instead of disappearing. They are removed before anything is
  // counted, so a deleted "urgent" cannot keep the weather stormy.
  const hiddenIds = [...dismissed, ...purged]
  const liveItems = [...withoutDismissed(items ?? [], hiddenIds), ...asHandledRows(dismissed)]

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

  // Only handled rows are hidden behind the bar. Undated rows stay in the list: they
  // have no date, so they simply sort to the bottom where they belong.
  const handled = liveItems.filter((item) => item.label === 'handled')

  // The bar divides the two lists: visible rows above it, revealed rows below it.
  // It never moves out from under the visible list.
  const visible = liveItems.filter((item) => item.label !== 'handled')
  // Leaving rows stay in place (sorted with the rest) while they animate out.
  const shown = leaving.length > 0 ? sortItems([...visible, ...leaving]) : visible

  const noticeBlock = notices.map((notice) => (
    <p
      key={`${notice.source}-${notice.kind}`}
      className={`notice notice-${notice.source === 'empty' ? 'empty' : notice.kind}`}
      role="status"
    >
      {messageFor(notice.kind, hasList, notice.source)}
    </p>
  ))

  const openItem = (item) => setPopup({ kind: 'note', item })

  return (
    <div
      className={`widget${expanded ? ' expanded' : ''}${resizing ? ' resizing' : ''}${
        zoom ? (zoom.animate ? ' zooming' : ' zoom-prep') : ''
      }`}
      style={zoom ? { width: `${zoom.width}px`, height: `${zoom.height}px` } : undefined}
    >
      {/* Frameless window: this strip is the drag handle */}
      <header className="titlebar">
        <span className="title">Briefing</span>
        <span className="titlebar-actions">
          <button
            type="button"
            className="expand-toggle"
            title={expanded ? 'Collapse (⌘E)' : 'Expand (⌘E)'}
            aria-label={expanded ? 'Collapse' : 'Expand'}
            onClick={toggleExpanded}
          >
            {expanded ? '⌄' : '⌃'}
          </button>
          <button
            type="button"
            className="close"
            title="Close"
            onClick={() => window.widget?.close()}
          >
            ×
          </button>
        </span>
      </header>

      <main className="content">
        <WindowScene weather={weatherFor(liveItems)} expanded={expanded} />

        {expanded ? (
          <>
            <div className="tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'tasks'}
                className={`tab${tab === 'tasks' ? ' tab-on' : ''}`}
                onClick={() => setTab('tasks')}
              >
                Tasks
                <span className="tab-count">{liveItems.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'reminders'}
                className={`tab${tab === 'reminders' ? ' tab-on' : ''}`}
                onClick={() => setTab('reminders')}
              >
                Reminders
                <span className="tab-count">{reminders.filter((entry) => !entry.done).length}</span>
              </button>

              <span className="tabs-spacer" />

              <button
                type="button"
                className="add-reminder"
                onClick={() => setPopup({ kind: 'new-reminder' })}
              >
                ＋ Add reminder
              </button>
            </div>

            {noticeBlock}

            {tab === 'tasks' ? (
              loading ? (
                <p className="empty">Loading your tasks…</p>
              ) : (
                <ExpandedTasks items={liveItems} notes={notes} onOpen={openItem} />
              )
            ) : (
              <ReminderList
                reminders={reminders}
                onToggle={toggleReminder}
                onRemove={removeReminder}
              />
            )}
          </>
        ) : (
          <>
            <p className="updated">
              {loading ? 'Loading…' : `Updated ${formatTime(updatedAt)}`}
            </p>

            {noticeBlock}

            {/* Only this column scrolls: the window and the footer stay put. */}
            <div className="list-scroll">
              {loading ? (
                <p className="empty">Loading your tasks…</p>
              ) : (
                <TaskList items={shown} notes={notes} onOpen={openItem} />
              )}

              {!loading && handled.length > 0 && (
                <>
                  <button
                    type="button"
                    className="hidden-bar"
                    onClick={() => setShowHidden((value) => !value)}
                  >
                    <span className="hidden-arrow">{showHidden ? '▾' : '▸'}</span>
                    <span className="hidden-label">
                      {showHidden ? 'Hide' : 'Show'} {handled.length} handled
                    </span>
                  </button>

                  {showHidden && (
                    <TaskList items={handled} notes={notes} onOpen={openItem} />
                  )}
                </>
              )}
            </div>
          </>
        )}
      </main>

      <footer className="footer">
        <button type="button" className="refresh" onClick={load} disabled={busy}>
          {busy && !loading
            ? busySeconds > 0
              ? `Refreshing… ${busySeconds}s`
              : 'Refreshing…'
            : 'Refresh'}
        </button>

        {expanded ? (
          <span className="footer-time">
            {updatedAt ? `Updated ${formatTime(updatedAt)}` : 'Not updated yet'}
          </span>
        ) : null}
      </footer>

      {popup ? (
        <Popup
          key={popup.kind === 'note' ? popup.item.id : 'new-reminder'}
          item={popup.kind === 'note' ? popup.item : null}
          initialNote={popup.kind === 'note' ? (notes[popup.item.id]?.text ?? '') : ''}
          onSaveNote={saveItemNote}
          onAddReminder={addReminder}
          onDelete={deleteItem}
          onRestore={() => restoreItem(popup.item.id)}
          onPurge={purgeItem}
          onClose={() => setPopup(null)}
        />
      ) : null}
    </div>
  )
}
