import { columns, filters } from "./data";

function routeName() {
  return window.location.pathname || "/board";
}

function Header() {
  return (
    <header className="board-header" data-component="BoardHeader">
      <div>
        <h1>Release board</h1>
        <p>Track UI work from triage to verification.</p>
      </div>
      <button className="primary-button" type="button">
        Add card
      </button>
    </header>
  );
}

function FilterBar() {
  return (
    <section className="filter-bar" data-component="FilterBar">
      {filters.map((filter, index) => (
        <button
          className={index === 0 ? "filter-chip active" : "filter-chip"}
          key={filter}
          type="button"
        >
          {filter}
        </button>
      ))}
    </section>
  );
}

function Board() {
  return (
    <section className="board-grid" data-component="KanbanBoard">
      {columns.map((column) => (
        <article className="board-column" key={column.title}>
          <div className="column-header">
            <h2>{column.title}</h2>
            <span className="column-count">{column.count}</span>
          </div>
          <div className="cards-stack">
            {column.cards.map((card) => (
              <div className="task-card" key={card}>
                <strong className="card-title">{card}</strong>
                <span>Owner assigned</span>
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}

function EmptyState() {
  return (
    <section className="empty-state" data-component="EmptyState">
      <h2>No matching cards</h2>
      <p>Clear filters or create a new card for this lane.</p>
      <button className="primary-button" type="button">
        Create card
      </button>
    </section>
  );
}

function SettingsDialog() {
  return (
    <div className="dialog-backdrop" data-component="SettingsDialogBackdrop">
      <section
        aria-modal="true"
        className="settings-dialog"
        data-component="SettingsDialog"
        role="dialog"
      >
        <h2>Board settings</h2>
        <p>Control how lanes are grouped for this release.</p>
        <label className="toggle-row">
          <input type="checkbox" checked readOnly />
          Show completed cards
        </label>
        <div className="dialog-actions">
          <button className="secondary-button" type="button">
            Cancel
          </button>
          <button className="primary-button" type="button">
            Save
          </button>
        </div>
      </section>
    </div>
  );
}

export function App() {
  const route = routeName();
  const params = new URLSearchParams(window.location.search);
  const showDialog = params.get("dialog") === "settings";

  return (
    <main className="board-shell" data-component="KanbanShell">
      <Header />
      <FilterBar />
      {route.includes("empty") ? <EmptyState /> : <Board />}
      {showDialog ? <SettingsDialog /> : null}
    </main>
  );
}
