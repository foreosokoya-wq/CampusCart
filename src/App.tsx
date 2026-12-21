import './App.css'

const STUDENT_FEATURES = [
  'Browse and search real campus inventory',
  'Check live stock levels and prices before walking over',
  'Ask natural-language product questions via AI assistant',
  'Build a cart, confirm orders, and track collection status',
]

const RETAILER_FEATURES = [
  'Add and edit products, prices, and stock quantities',
  'Accept or reject incoming student orders',
  'Set preparation details and mark orders ready or collected',
  'View basic sales and order summaries',
]

const MVP_MILESTONES = [
  { id: 1, label: 'Project foundation', done: true },
  { id: 2, label: 'Database design & Supabase integration', done: false },
  { id: 3, label: 'Product catalogue & inventory management', done: false },
  { id: 4, label: 'Retailer dashboard', done: false },
  { id: 5, label: 'Student catalogue & shopping cart', done: false },
  { id: 6, label: 'Order submission & management', done: false },
  { id: 7, label: 'Order status & collection info', done: false },
  { id: 8, label: 'Student-facing AI chatbot', done: false },
  { id: 9, label: 'n8n notifications & automation', done: false },
  { id: 10, label: 'Testing & deployment preparation', done: false },
]

function CartIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 4h2.2l2.1 10.5a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 7.5H6.2" />
      <circle cx="9.5" cy="19.5" r="1.3" />
      <circle cx="17.5" cy="19.5" r="1.3" />
    </svg>
  )
}

function App() {
  return (
    <div className="page">
      <header className="site-header">
        <div className="container header-inner">
          <a href="#top" className="brand">
            <span className="brand-mark">
              <CartIcon />
            </span>
            <span>CampusCart</span>
          </a>
          <span className="env-badge">
            <span className="env-dot" aria-hidden="true" />
            MVP Foundation
          </span>
        </div>
      </header>

      <main id="top" className="main">
        <div className="container">
          <section className="hero" aria-labelledby="hero-title">
            <span className="eyebrow">One retailer · One campus</span>
            <h1 id="hero-title">Skip the queue. Check stock before you walk.</h1>
            <p className="hero-lead">
              CampusCart connects students with campus shops for real-time
              product availability, clear pricing, simple ordering, and pickup
              updates.
            </p>
            <div className="status-note" role="status">
              <strong>Milestone 1 ready:</strong>
              <span>
                React + TypeScript + Vite environment is running. Backend,
                auth, n8n, and AI come in upcoming milestones.
              </span>
            </div>
          </section>

          <section className="section" aria-labelledby="roles-heading">
            <h2 id="roles-heading" className="section-heading">
              Designed for two roles
            </h2>
            <div className="card-grid">
              <article className="card">
                <div className="card-header">
                  <h3>Students</h3>
                  <span className="tag">Planned</span>
                </div>
                <p className="card-summary">
                  Fast, mobile-friendly ordering backed by the retailer&apos;s
                  actual inventory.
                </p>
                <ul className="feature-list">
                  {STUDENT_FEATURES.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>

              <article className="card">
                <div className="card-header">
                  <h3>Retailer</h3>
                  <span className="tag">Planned</span>
                </div>
                <p className="card-summary">
                  A private dashboard to keep stock accurate and manage orders
                  from request to collection.
                </p>
                <ul className="feature-list">
                  {RETAILER_FEATURES.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            </div>
          </section>

          <section className="section" aria-labelledby="roadmap-heading">
            <h2 id="roadmap-heading" className="section-heading">
              MVP build order
            </h2>
            <div className="roadmap">
              <ol className="roadmap-list">
                {MVP_MILESTONES.map((step) => (
                  <li
                    key={step.id}
                    className={`roadmap-item${step.done ? ' is-done' : ''}`}
                  >
                    <span className="step-num">{step.id}</span>
                    <span>{step.label}</span>
                    {step.done && <span className="step-state">Ready</span>}
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <aside className="principles" aria-label="Core engineering principle">
            <strong>Built on a simple rule</strong>
            <p>
              The database is always the source of truth for prices, stock, and
              orders. AI will help students ask questions and prepare orders,
              but will never invent availability, totals, confirmations, or
              pickup times.
            </p>
          </aside>
        </div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>CampusCart · Local development preview</span>
          <span>See PROJECT_CONTEXT.md for architecture &amp; principles</span>
        </div>
      </footer>
    </div>
  )
}

export default App
