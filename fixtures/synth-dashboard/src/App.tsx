import { activity, customers, metrics } from "./data";

function currentRoute() {
  return window.location.pathname || "/dashboard/overview";
}

function Sidebar() {
  return (
    <aside className="sidebar" data-component="DashboardSidebar">
      <div className="brand">Atlas Ops</div>
      <nav aria-label="Dashboard sections">
        <a href="/dashboard/overview">Overview</a>
        <a href="/dashboard/customers">Customers</a>
        <a href="/dashboard/billing">Billing</a>
      </nav>
    </aside>
  );
}

function MetricsGrid() {
  return (
    <section className="metrics-grid" data-component="MetricsGrid">
      {metrics.map((metric) => (
        <article className="metric-card" key={metric.label}>
          <div className="metric-label">{metric.label}</div>
          <div className="metric-value">{metric.value}</div>
          <div className={`status-pill status-${metric.status}`}>
            {metric.trend}
          </div>
        </article>
      ))}
    </section>
  );
}

function CustomersTable() {
  return (
    <section className="panel" data-component="CustomersTable">
      <div className="panel-header">
        <div>
          <h2>Customer accounts</h2>
          <p>Accounts requiring weekly operational review.</p>
        </div>
        <button className="button" type="button">
          Invite
        </button>
      </div>
      <table className="customers-table">
        <thead>
          <tr>
            <th>Account</th>
            <th>Owner</th>
            <th>Status</th>
            <th>Spend</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.name}>
              <td>
                <span className="customer-name">{customer.name}</span>
              </td>
              <td>{customer.owner}</td>
              <td>
                <span
                  className={
                    customer.status === "Healthy"
                      ? "status-pill status-ok"
                      : customer.status === "Watch"
                        ? "status-pill status-warn"
                        : "status-pill status-danger"
                  }
                >
                  {customer.status}
                </span>
              </td>
              <td>{customer.spend}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function BillingPanel() {
  return (
    <section className="panel" data-component="BillingPanel">
      <div className="panel-header">
        <div>
          <h2>Billing queue</h2>
          <p>Unblocked invoices move automatically at 5 PM.</p>
        </div>
        <button className="button" disabled type="button">
          Export
        </button>
      </div>
      <div className="billing-list">
        <div>
          <strong>Ready for review</strong>
          <span>$74,100</span>
        </div>
        <div>
          <strong>Needs approval</strong>
          <span>$21,450</span>
        </div>
        <div>
          <strong>Blocked by contract</strong>
          <span>$8,500</span>
        </div>
      </div>
    </section>
  );
}

function ActivityPanel() {
  return (
    <section className="panel" data-component="ActivityPanel">
      <h2>Recent activity</h2>
      <ul className="activity-list">
        {activity.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function InviteModal() {
  return (
    <div className="modal-backdrop" data-component="InviteModalBackdrop">
      <section
        aria-modal="true"
        className="modal"
        data-component="InviteModal"
        role="dialog"
      >
        <h2>Invite teammate</h2>
        <p>Send a limited access invitation to an account owner.</p>
        <label>
          Email
          <input value="ops@example.com" readOnly />
        </label>
        <div className="modal-actions">
          <button className="button ghost" type="button">
            Cancel
          </button>
          <button className="button" type="button">
            Send invite
          </button>
        </div>
      </section>
    </div>
  );
}

export function App() {
  const route = currentRoute();
  const params = new URLSearchParams(window.location.search);
  const showModal = params.get("modal") === "invite";

  return (
    <div className="shell">
      <Sidebar />
      <main className="content" data-component="DashboardContent">
        <header className="topbar">
          <div>
            <h1>
              {route.includes("customers")
                ? "Customer operations"
                : route.includes("billing")
                  ? "Billing operations"
                  : "Operations overview"}
            </h1>
            <p>Regional operating metrics and account health.</p>
          </div>
          <button className="button" type="button">
            New review
          </button>
        </header>
        <MetricsGrid />
        {route.includes("customers") ? <CustomersTable /> : null}
        {route.includes("billing") ? <BillingPanel /> : null}
        {!route.includes("customers") && !route.includes("billing") ? (
          <ActivityPanel />
        ) : null}
      </main>
      {showModal ? <InviteModal /> : null}
    </div>
  );
}
