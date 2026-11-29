import sample from '../data/sample.json'
import TaskList from './components/TaskList.jsx'
import { sortByDue } from './lib/items.js'

// Hardcoded for now. A later ticket replaces this with data from the main
// process (Notion + Gmail). TaskList does not change when that happens.
const items = sortByDue(sample.items)

export default function App() {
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
        <TaskList items={items} />
      </main>
    </div>
  )
}
