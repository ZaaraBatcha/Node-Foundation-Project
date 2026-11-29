export default function App() {
  return (
    <div className="widget">
      {/*
        A frameless window has no title bar, so this strip is the drag handle.
        It is marked draggable in index.css with -webkit-app-region: drag.
      */}
      <header className="titlebar">
        <span className="title">Widget</span>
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
        <p className="hello">Hello widget</p>
      </main>
    </div>
  )
}
