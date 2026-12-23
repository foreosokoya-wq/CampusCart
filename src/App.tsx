import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import RetailerDashboard from './components/RetailerDashboard'
import RetailerSignIn from './components/RetailerSignIn'
import { formatNaira } from './lib/format'
import { supabase } from './lib/supabase'
import type { CartItem, Product } from './types/product'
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
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [cart, setCart] = useState<CartItem[]>([])
  const [cartMessage, setCartMessage] = useState<string | null>(null)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [confirmedOrder, setConfirmedOrder] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)
  const [completedOrder, setCompletedOrder] = useState<{ reference: string; trackingToken: string; total: number } | null>(null)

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
        .select('id, name, description, category, price_naira, stock_quantity, is_active')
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

  const categories = Array.from(new Set(products.map((product) => product.category))).sort()
  const normalisedSearch = searchQuery.trim().toLowerCase()
  const filteredProducts = products.filter((product) => {
    const matchesSearch = !normalisedSearch || product.name.toLowerCase().includes(normalisedSearch)
    const matchesCategory = selectedCategory === 'All' || product.category === selectedCategory
    return matchesSearch && matchesCategory
  })

  const cartCount = cart.reduce((count, item) => count + item.quantity, 0)
  const cartSubtotal = cart.reduce((total, item) => {
    const price = typeof item.product.price_naira === 'string'
      ? Number(item.product.price_naira)
      : item.product.price_naira
    return total + (Number.isFinite(price) ? price * item.quantity : 0)
  }, 0)

  function addToCart(product: Product) {
    if (product.is_active === false) {
      setCartMessage('This product is inactive and cannot be added to the cart.')
      return
    }
    if (product.stock_quantity <= 0) {
      setCartMessage('This product is currently out of stock.')
      return
    }

    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.product.id === product.id)
      if (existing) {
        if (existing.quantity >= product.stock_quantity) {
          setCartMessage(`Only ${product.stock_quantity} ${product.stock_quantity === 1 ? 'item' : 'items'} are available.`)
          return currentCart
        }
        setCartMessage(`${product.name} quantity increased.`)
        return currentCart.map((item) => item.product.id === product.id
          ? { ...item, quantity: item.quantity + 1 }
          : item)
      }

      setCartMessage(`${product.name} added to cart.`)
      return [...currentCart, { product, quantity: 1 }]
    })
  }

  function updateCartQuantity(productId: string, quantity: number) {
    const cartItem = cart.find((item) => item.product.id === productId)
    if (!cartItem) return

    if (quantity <= 0) {
      removeFromCart(productId)
      return
    }

    const cappedQuantity = Math.min(quantity, cartItem.product.stock_quantity)
    setCart((currentCart) => currentCart.map((item) => item.product.id === productId
      ? { ...item, quantity: cappedQuantity }
      : item))

    if (quantity > cartItem.product.stock_quantity) {
      setCartMessage(`Only ${cartItem.product.stock_quantity} ${cartItem.product.stock_quantity === 1 ? 'item' : 'items'} are available.`)
    } else {
      setCartMessage(null)
    }
  }

  function removeFromCart(productId: string) {
    const item = cart.find((cartItem) => cartItem.product.id === productId)
    setCart((currentCart) => currentCart.filter((cartItem) => cartItem.product.id !== productId))
    setCartMessage(item ? `${item.product.name} removed from cart.` : null)
  }

  function openCheckout() {
    if (cart.length === 0) return
    setCheckoutOpen(true)
    setConfirmedOrder(false)
    setCheckoutError(null)
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const name = customerName.trim()
    const phone = customerPhone.trim()
    if (!name) {
      setCheckoutError('Enter your name.')
      return
    }
    if (!phone) {
      setCheckoutError('Enter your phone number.')
      return
    }
    if (!confirmedOrder) {
      setCheckoutError('Confirm that you reviewed the order before submitting.')
      return
    }

    setSubmitting(true)
    setCheckoutError(null)

    const { data: storeData, error: storeError } = await supabase
      .from('stores')
      .select('id')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle()

    if (storeError || !storeData) {
      setCheckoutError('The store is unavailable right now. Please try again.')
      setSubmitting(false)
      return
    }

    const requestedItems = cart.map((item) => ({
      product_id: item.product.id,
      quantity: item.quantity,
    }))

    const { data, error } = await supabase.rpc('place_order', {
      p_store_id: storeData.id,
      p_customer_name: name,
      p_customer_phone: phone,
      p_items: requestedItems,
    })

    if (error) {
      setCheckoutError(error.message || 'Unable to place the order. Please try again.')
      setSubmitting(false)
      return
    }

    const result = Array.isArray(data)
      ? data[0]
      : data && typeof data === 'object'
        ? data
        : null

    if (
      !result
      || typeof result.order_reference !== 'string'
      || typeof result.tracking_token !== 'string'
      || !Number.isFinite(Number(result.total_naira))
    ) {
      setCheckoutError('The order could not be confirmed. Please try again.')
      setSubmitting(false)
      return
    }

    setCompletedOrder({
      reference: result.order_reference,
      trackingToken: result.tracking_token,
      total: Number(result.total_naira),
    })
    setCart([])
    setCheckoutOpen(false)
    setConfirmedOrder(false)
    setCustomerName('')
    setCustomerPhone('')
    setSubmitting(false)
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

            {!loading && !error && products.length > 0 && (
              <div className="catalogue-controls">
                <div className="field search-field">
                  <label className="field-label" htmlFor="product-search">Search products</label>
                  <input
                    id="product-search"
                    className="field-input"
                    type="search"
                    placeholder="Search by product name"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>
                <div className="field category-field">
                  <label className="field-label" htmlFor="category-filter">Category</label>
                  <select
                    id="category-filter"
                    className="field-input"
                    value={selectedCategory}
                    onChange={(event) => setSelectedCategory(event.target.value)}
                  >
                    <option value="All">All categories</option>
                    {categories.map((category) => (
                      <option value={category} key={category}>{category}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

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

            {!loading && !error && products.length > 0 && filteredProducts.length === 0 && (
              <div className="state-panel">
                <p className="state-title">No matching products</p>
                <p className="state-copy">
                  Try a different search term or category.
                </p>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setSearchQuery('')
                    setSelectedCategory('All')
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}

            {!loading && !error && filteredProducts.length > 0 && (
              <div className="product-grid">
                {filteredProducts.map((product) => {
                  const stock = getStockInfo(product.stock_quantity)
                  const cartQuantity = cart.find((item) => item.product.id === product.id)?.quantity ?? 0
                  const cannotAdd = product.is_active === false || product.stock_quantity <= 0 || cartQuantity >= product.stock_quantity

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

                      <button
                        type="button"
                        className="primary-button catalogue-add-button"
                        onClick={() => addToCart(product)}
                        disabled={cannotAdd}
                      >
                        {cartQuantity >= product.stock_quantity && product.stock_quantity > 0
                          ? 'Stock limit reached'
                          : product.stock_quantity <= 0
                            ? 'Out of stock'
                            : cartQuantity > 0
                              ? `Add another · ${cartQuantity} in cart`
                              : 'Add to cart'}
                      </button>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="cart-section" aria-labelledby="cart-heading">
            <div className="section-header">
              <h2 id="cart-heading" className="section-heading">Shopping cart</h2>
              {cartCount > 0 && (
                <span className="count-pill">
                  {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>

            {cartMessage && (
              <div className="cart-message" role="status">{cartMessage}</div>
            )}

            {cart.length === 0 ? (
              <div className="state-panel cart-empty">
                <p className="state-title">Your cart is empty</p>
                <p className="state-copy">
                  Add an available product from the catalogue to prepare for checkout.
                </p>
              </div>
            ) : (
              <div className="cart-panel">
                <div className="cart-items">
                  {cart.map((item) => {
                    const price = typeof item.product.price_naira === 'string'
                      ? Number(item.product.price_naira)
                      : item.product.price_naira
                    const lineTotal = (Number.isFinite(price) ? price : 0) * item.quantity

                    return (
                      <article className="cart-item" key={item.product.id}>
                        <div className="cart-item-info">
                          <h3 className="cart-item-name">{item.product.name}</h3>
                          <span className="cart-unit-price">
                            {formatNaira(item.product.price_naira)} each
                          </span>
                        </div>
                        <div className="cart-item-controls">
                          <div className="quantity-controls" aria-label={`Quantity for ${item.product.name}`}>
                            <button
                              type="button"
                              className="quantity-button"
                              onClick={() => updateCartQuantity(item.product.id, item.quantity - 1)}
                              aria-label={`Decrease ${item.product.name} quantity`}
                            >−</button>
                            <span className="quantity-value" aria-live="polite">{item.quantity}</span>
                            <button
                              type="button"
                              className="quantity-button"
                              onClick={() => updateCartQuantity(item.product.id, item.quantity + 1)}
                              disabled={item.quantity >= item.product.stock_quantity}
                              aria-label={`Increase ${item.product.name} quantity`}
                            >+</button>
                          </div>
                          <strong className="cart-line-total">{formatNaira(lineTotal)}</strong>
                          <button
                            type="button"
                            className="text-button cart-remove"
                            onClick={() => removeFromCart(item.product.id)}
                          >Remove</button>
                        </div>
                      </article>
                    )
                  })}
                </div>

                <div className="cart-summary">
                  <div className="cart-total-row">
                    <span>Subtotal</span>
                    <strong>{formatNaira(cartSubtotal)}</strong>
                  </div>
                  <div className="cart-total-row is-total">
                    <span>Total</span>
                    <strong>{formatNaira(cartSubtotal)}</strong>
                  </div>
                  <button
                    type="button"
                    className="primary-button checkout-button"
                    onClick={openCheckout}
                    disabled={submitting}
                  >
                    Proceed to checkout
                  </button>
                </div>
              </div>
            )}

            {completedOrder && (
              <div className="checkout-success" role="status">
                <span className="eyebrow">Order confirmed</span>
                <h3>Thank you — your order is pending.</h3>
                <p><strong>Order reference:</strong> {completedOrder.reference}</p>
                <p><strong>Total:</strong> {formatNaira(completedOrder.total)}</p>
                <p className="checkout-tracking">
                  <strong>Tracking token:</strong>{' '}
                  <code>{completedOrder.trackingToken}</code>
                </p>
                <p className="state-copy">
                  Save this tracking token and order reference. A public tracking page can use this token after the tracking RPC is added.
                </p>
              </div>
            )}

            {checkoutOpen && (
              <form className="checkout-form" onSubmit={(event) => void submitOrder(event)} noValidate>
                <h3 className="product-form-title">Guest checkout</h3>
                <div className="checkout-fields">
                  <div className="field">
                    <label className="field-label" htmlFor="checkout-name">Your name</label>
                    <input
                      id="checkout-name"
                      className="field-input"
                      autoComplete="name"
                      value={customerName}
                      onChange={(event) => setCustomerName(event.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="checkout-phone">Phone number</label>
                    <input
                      id="checkout-phone"
                      className="field-input"
                      type="tel"
                      autoComplete="tel"
                      value={customerPhone}
                      onChange={(event) => setCustomerPhone(event.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                </div>

                <div className="order-review">
                  <h4>Order review</h4>
                  {cart.map((item) => {
                    const price = typeof item.product.price_naira === 'string'
                      ? Number(item.product.price_naira)
                      : item.product.price_naira
                    const lineTotal = (Number.isFinite(price) ? price : 0) * item.quantity
                    return (
                      <div className="order-review-row" key={item.product.id}>
                        <span>{item.product.name} × {item.quantity}</span>
                        <strong>{formatNaira(lineTotal)}</strong>
                      </div>
                    )
                  })}
                  <div className="order-review-row order-review-total">
                    <span>Estimated total</span>
                    <strong>{formatNaira(cartSubtotal)}</strong>
                  </div>
                </div>

                {checkoutError && <div className="form-error" role="alert">{checkoutError}</div>}

                <label className="confirm-checkbox">
                  <input
                    type="checkbox"
                    checked={confirmedOrder}
                    onChange={(event) => setConfirmedOrder(event.target.checked)}
                    disabled={submitting}
                  />
                  I have reviewed this order and want to submit it.
                </label>

                <div className="checkout-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setCheckoutOpen(false)}
                    disabled={submitting}
                  >
                    Back to cart
                  </button>
                  <button type="submit" className="primary-button" disabled={submitting || !confirmedOrder}>
                    {submitting ? 'Submitting…' : 'Confirm and place order'}
                  </button>
                </div>
              </form>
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
