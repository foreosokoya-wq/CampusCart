import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import RetailerDashboard from './components/RetailerDashboard'
import RetailerSignIn from './components/RetailerSignIn'
import { formatNaira } from './lib/format'
import { supabase } from './lib/supabase'
import type { Product } from './types/product'
import './App.css'

type AppView = 'catalogue' | 'retailer'

const LOW_STOCK_THRESHOLD = 5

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

function getStockInfo(quantity: number): { label: string; className: string } {
  if (quantity <= 0) {
    return { label: 'Out of stock', className: 'is-out' }
  }
  if (quantity <= LOW_STOCK_THRESHOLD) {
    return { label: `Low stock · ${quantity} left`, className: 'is-low' }
  }
  return { label: `${quantity} in stock`, className: 'is-in' }
}

function App() {
  const [view, setView] = useState<AppView>('catalogue')
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) {
          setSession(data.session)
          setAuthLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSession(null)
          setAuthLoading(false)
        }
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!cancelled) {
        setSession(nextSession)
        setAuthLoading(false)
      }
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function fetchProducts() {
      const { data, error: queryError } = await supabase
        .from('products')
        .select('id, name, description, category, price_naira, stock_quantity')
        .eq('is_active', true)
        .order('category', { ascending: true })
        .order('name', { ascending: true })

      if (cancelled) {
        return
      }

      if (queryError) {
        setError('Unable to load products right now. Please try again.')
        setProducts([])
        setLoading(false)
        return
      }

      setProducts((data as Product[] | null) ?? [])
      setLoading(false)
    }

    void fetchProducts()

    return () => {
      cancelled = true
    }
  }, [refreshKey])

  function handleRetry() {
    setLoading(true)
    setError(null)
    setRefreshKey((count) => count + 1)
  }

  return (
    <div className="page">
      <header className="site-header">
        <div className="container header-inner">
          <a
            href="#top"
            className="brand"
            onClick={(event) => {
              event.preventDefault()
              setView('catalogue')
            }}
          >
            <span className="brand-mark">
              <CartIcon />
            </span>
            <span>CampusCart</span>
          </a>
          <div className="header-actions">
            {view === 'catalogue' ? (
              <>
                <span className="env-badge">
                  <span className="env-dot" aria-hidden="true" />
                  Live Catalogue
                </span>
                <button
                  type="button"
                  className="nav-button"
                  onClick={() => setView('retailer')}
                >
                  {session ? 'Retailer dashboard' : 'Retailer sign in'}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="nav-button"
                onClick={() => setView('catalogue')}
              >
                Student catalogue
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="main">
        <div className="container">
          {view === 'retailer' ? (
            authLoading ? (
              <section className="auth-shell" aria-label="Checking session">
                <div className="state-panel" role="status" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <p className="state-title">Checking session…</p>
                  <p className="state-copy">
                    Verifying your retailer sign-in status.
                  </p>
                </div>
              </section>
            ) : session ? (
              <RetailerDashboard
                email={session.user.email ?? 'Retailer account'}
                onBackToCatalogue={() => setView('catalogue')}
              />
            ) : (
              <RetailerSignIn
                onBackToCatalogue={() => setView('catalogue')}
              />
            )
          ) : (
            <>
              <section className="hero" aria-labelledby="hero-title">
            <span className="eyebrow">One retailer · One campus</span>
            <h1 id="hero-title">Skip the queue. Check stock before you walk.</h1>
            <p className="hero-lead">
              Browse live prices and available stock directly from the campus
              shop before heading over.
            </p>
          </section>

          <section className="section" aria-labelledby="catalogue-heading">
            <div className="section-header">
              <h2 id="catalogue-heading" className="section-heading">
                Available products
              </h2>
              {!loading && !error && products.length > 0 && (
                <span className="count-pill">
                  {products.length}{' '}
                  {products.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>

            {loading && (
              <div className="state-panel" role="status" aria-live="polite">
                <div className="spinner" aria-hidden="true" />
                <p className="state-title">Loading products…</p>
                <p className="state-copy">
                  Fetching current stock and prices from the store.
                </p>
              </div>
            )}

            {!loading && error && (
              <div className="state-panel is-error" role="alert">
                <p className="state-title">Could not load catalogue</p>
                <p className="state-copy">{error}</p>
                <button
                  type="button"
                  className="retry-button"
                  onClick={handleRetry}
                >
                  Try again
                </button>
              </div>
            )}

            {!loading && !error && products.length === 0 && (
              <div className="state-panel" role="status">
                <p className="state-title">No products available</p>
                <p className="state-copy">
                  There are no active products listed right now. Please check
                  back soon.
                </p>
              </div>
            )}

            {!loading && !error && products.length > 0 && (
              <div className="product-grid">
                {products.map((product) => {
                  const stock = getStockInfo(product.stock_quantity)
                  return (
                    <article key={product.id} className="product-card">
                      <div className="product-top">
                        <span className="tag">{product.category}</span>
                        <span className={`stock-pill ${stock.className}`}>
                          {stock.label}
                        </span>
                      </div>

                      <h3 className="product-name">{product.name}</h3>

                      <p className="product-description">
                        {product.description?.trim()
                          ? product.description
                          : 'No description provided.'}
                      </p>

                      <div className="product-footer">
                        <span className="product-price">
                          {formatNaira(product.price_naira)}
                        </span>
                        <span className="stock-meta">
                          Qty: {product.stock_quantity}
                        </span>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <aside className="principles" aria-label="Core engineering principle">
            <strong>Live inventory</strong>
            <p>
              Products, NGN prices, and stock quantities shown above are loaded
              directly from the store&apos;s Supabase database.
            </p>
          </aside>
            </>
          )}
        </div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>CampusCart · Campus ordering MVP</span>
          <span>Live product catalogue preview</span>
        </div>
      </footer>
    </div>
  )
}

export default App
