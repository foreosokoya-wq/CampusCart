import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { formatNaira } from '../lib/format'

interface RetailerDashboardProps {
  email: string
  onBackToCatalogue: () => void
}

interface Store {
  id: string
  name: string
}

interface Product {
  id: string
  store_id: string
  name: string
  description: string | null
  category: string
  price_naira: number | string
  stock_quantity: number
  is_active: boolean
}

interface OrderItem {
  id: string
  product_name: string
  quantity: number
  unit_price_naira: number | string
}

interface StoreOrder {
  id: string
  order_reference: string
  customer_name: string
  customer_phone: string
  status: string
  total_naira: number | string
  created_at: string
  order_items: OrderItem[]
}

interface ProductForm {
  name: string
  description: string
  category: string
  price_naira: string
  stock_quantity: string
}

const EMPTY_FORM: ProductForm = {
  name: '',
  description: '',
  category: 'General',
  price_naira: '',
  stock_quantity: '0',
}

function RetailerDashboard({
  email,
  onBackToCatalogue,
}: RetailerDashboardProps) {
  const [store, setStore] = useState<Store | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<StoreOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM)
  const [formOpen, setFormOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  async function loadStoreAndProducts() {
    setLoading(true)
    setError(null)

    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError || !authData.user) {
      setStore(null)
      setProducts([])
      setError('Unable to verify your retailer account. Please sign in again.')
      setLoading(false)
      return
    }

    const { data: storeData, error: storeError } = await supabase
      .from('stores')
      .select('id, name')
      .eq('owner_user_id', authData.user.id)
      .maybeSingle()

    if (storeError) {
      setStore(null)
      setProducts([])
      setError('Unable to load your store. Please try again.')
      setLoading(false)
      return
    }

    if (!storeData) {
      setStore(null)
      setProducts([])
      setError('No store is associated with this retailer account.')
      setLoading(false)
      return
    }

    setStore(storeData as Store)

    const { data: productData, error: productError } = await supabase
      .from('products')
      .select('id, store_id, name, description, category, price_naira, stock_quantity, is_active')
      .eq('store_id', storeData.id)
      .order('category', { ascending: true })
      .order('name', { ascending: true })

    if (productError) {
      setProducts([])
      setError('Unable to load products for this store. Please try again.')
      setLoading(false)
      return
    }

    setProducts((productData as Product[] | null) ?? [])

    const { data: orderData, error: orderError } = await supabase
      .from('orders')
      .select('id, order_reference, customer_name, customer_phone, status, total_naira, created_at, order_items(id, product_name, quantity, unit_price_naira)')
      .eq('store_id', storeData.id)
      .order('created_at', { ascending: false })

    if (orderError) {
      setOrders([])
      setError('Your store loaded, but incoming orders could not be loaded. Please try again.')
    } else {
      setOrders((orderData as unknown as StoreOrder[] | null) ?? [])
    }

    setLoading(false)
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadStoreAndProducts()
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [])

  function openAddForm() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormOpen(true)
    setError(null)
    setSuccess(null)
  }

  function openEditForm(product: Product) {
    setEditingId(product.id)
    setForm({
      name: product.name,
      description: product.description ?? '',
      category: product.category,
      price_naira: String(product.price_naira),
      stock_quantity: String(product.stock_quantity),
    })
    setFormOpen(true)
    setError(null)
    setSuccess(null)
  }

  function closeForm() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormOpen(false)
  }

  function validateForm(): string | null {
    const name = form.name.trim()
    const category = form.category.trim()
    const price = Number(form.price_naira)
    const stock = Number(form.stock_quantity)

    if (!name) return 'Enter a product name.'
    if (!category) return 'Enter a category.'
    if (form.price_naira.trim() === '' || !Number.isFinite(price) || price < 0) {
      return 'Enter a valid price of zero or more.'
    }
    if (form.stock_quantity.trim() === '' || !Number.isInteger(stock) || stock < 0) {
      return 'Stock quantity must be a whole number of zero or more.'
    }
    return null
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validationError = validateForm()
    if (validationError) {
      setError(validationError)
      setSuccess(null)
      return
    }
    if (!store) {
      setError('Your store could not be identified. Please reload the dashboard.')
      return
    }

    setSaving(true)
    setError(null)
    setSuccess(null)

    const productValues = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      category: form.category.trim(),
      price_naira: Number(form.price_naira),
      stock_quantity: Number(form.stock_quantity),
    }

    if (editingId) {
      const { error: updateError } = await supabase
        .from('products')
        .update(productValues)
        .eq('id', editingId)
        .eq('store_id', store.id)

      if (updateError) {
        setError('Unable to update this product. Check your access and try again.')
        setSaving(false)
        return
      }

      setSuccess('Product updated successfully.')
    } else {
      const { error: insertError } = await supabase
        .from('products')
        .insert({ ...productValues, store_id: store.id, is_active: true })

      if (insertError) {
        setError('Unable to add this product. Check your access and try again.')
        setSaving(false)
        return
      }

      setSuccess('Product added successfully.')
    }

    setSaving(false)
    closeForm()
    await loadStoreAndProducts()
  }

  async function toggleActive(product: Product) {
    setTogglingId(product.id)
    setError(null)
    setSuccess(null)

    const { error: toggleError } = await supabase
      .from('products')
      .update({ is_active: !product.is_active })
      .eq('id', product.id)
      .eq('store_id', store?.id)

    if (toggleError) {
      setError('Unable to change this product’s availability. Please try again.')
      setTogglingId(null)
      return
    }

    setSuccess(product.is_active ? 'Product deactivated.' : 'Product reactivated.')
    setTogglingId(null)
    await loadStoreAndProducts()
  }

  async function handleSignOut() {
    setSigningOut(true)
    setError(null)

    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) {
      setError('Unable to sign out right now. Please try again.')
      setSigningOut(false)
    }
  }

  return (
    <section className="dashboard-shell" aria-labelledby="retailer-dashboard-heading">
      <div className="panel-card dashboard-panel">
        <div className="dashboard-header">
          <div>
            <span className="eyebrow">Protected Area</span>
            <h1 id="retailer-dashboard-heading" className="panel-title">
              Retailer dashboard
            </h1>
            {store && <p className="dashboard-store-name">{store.name}</p>}
          </div>
          <span className="env-badge">
            <span className="env-dot" aria-hidden="true" />
            Signed in
          </span>
        </div>

        <div className="account-box">
          <span className="account-label">Signed-in account</span>
          <strong className="account-email">{email}</strong>
        </div>

        {success && <div className="form-success" role="status">{success}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}

        {loading ? (
          <div className="state-panel" role="status" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p className="state-title">Loading store products…</p>
          </div>
        ) : !store ? (
          <div className="state-panel is-error" role="alert">
            <p className="state-title">Store unavailable</p>
            <p className="state-copy">No owned store was found for this account.</p>
            <button type="button" className="retry-button" onClick={() => void loadStoreAndProducts()}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="product-manager-header">
              <div>
                <h2 className="section-heading">Products</h2>
                <span className="count-pill">
                  {products.length} {products.length === 1 ? 'item' : 'items'}
                </span>
              </div>
              <button type="button" className="primary-button" onClick={openAddForm}>
                Add product
              </button>
            </div>

            {formOpen && (
              <form className="product-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
                <h3 className="product-form-title">{editingId ? 'Edit product' : 'Add product'}</h3>
                <div className="product-form-grid">
                  <div className="field">
                    <label className="field-label" htmlFor="product-name">Name</label>
                    <input id="product-name" className="field-input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} disabled={saving} required />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="product-category">Category</label>
                    <input id="product-category" className="field-input" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} disabled={saving} required />
                  </div>
                  <div className="field field-span">
                    <label className="field-label" htmlFor="product-description">Description</label>
                    <textarea id="product-description" className="field-input field-textarea" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} disabled={saving} />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="product-price">Price (NGN)</label>
                    <input id="product-price" className="field-input" type="number" min="0" step="0.01" inputMode="decimal" value={form.price_naira} onChange={(event) => setForm({ ...form, price_naira: event.target.value })} disabled={saving} required />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="product-stock">Stock quantity</label>
                    <input id="product-stock" className="field-input" type="number" min="0" step="1" inputMode="numeric" value={form.stock_quantity} onChange={(event) => setForm({ ...form, stock_quantity: event.target.value })} disabled={saving} required />
                  </div>
                </div>
                <div className="product-form-actions">
                  <button type="button" className="secondary-button" onClick={closeForm} disabled={saving}>Cancel</button>
                  <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Add product'}</button>
                </div>
              </form>
            )}

            {products.length === 0 ? (
              <div className="state-panel">
                <p className="state-title">No products yet</p>
                <p className="state-copy">Add your first product to start building the store catalogue.</p>
              </div>
            ) : (
              <div className="management-grid">
                {products.map((product) => (
                  <article className={`management-card${product.is_active ? '' : ' is-inactive'}`} key={product.id}>
                    <div className="product-top">
                      <span className="tag">{product.category}</span>
                      <span className={`stock-pill ${product.is_active ? (product.stock_quantity <= 5 ? 'is-low' : 'is-in') : 'is-out'}`}>
                        {product.is_active ? (product.stock_quantity <= 0 ? 'Out of stock' : product.stock_quantity <= 5 ? `Low stock · ${product.stock_quantity} left` : 'Active') : 'Inactive'}
                      </span>
                    </div>
                    <h3 className="product-name">{product.name}</h3>
                    <p className="product-description">{product.description?.trim() ? product.description : 'No description provided.'}</p>
                    <div className="management-meta">
                      <strong>{formatNaira(product.price_naira)}</strong>
                      <span>Stock: {product.stock_quantity}</span>
                    </div>
                    <div className="management-actions">
                      <button type="button" className="secondary-button" onClick={() => openEditForm(product)} disabled={saving || togglingId !== null}>Edit</button>
                      <button type="button" className={product.is_active ? 'danger-button' : 'primary-button'} onClick={() => void toggleActive(product)} disabled={saving || togglingId !== null || !store}>
                        {togglingId === product.id ? 'Saving…' : product.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <div className="incoming-orders-section">
              <div className="product-manager-header">
                <div>
                  <h2 className="section-heading">Incoming orders</h2>
                  <span className="count-pill">
                    {orders.length} {orders.length === 1 ? 'order' : 'orders'}
                  </span>
                </div>
              </div>

              {orders.length === 0 ? (
                <div className="state-panel">
                  <p className="state-title">No incoming orders</p>
                  <p className="state-copy">New customer orders will appear here.</p>
                </div>
              ) : (
                <div className="orders-list">
                  {orders.map((order) => (
                    <article className="order-card" key={order.id}>
                      <div className="order-card-header">
                        <div>
                          <span className="account-label">Order reference</span>
                          <h3 className="order-reference">{order.order_reference}</h3>
                        </div>
                        <span className={`order-status status-${order.status}`}>{order.status}</span>
                      </div>
                      <div className="order-customer">
                        <span><strong>Customer:</strong> {order.customer_name}</span>
                        <span><strong>Phone:</strong> {order.customer_phone}</span>
                      </div>
                      <div className="order-lines">
                        {order.order_items.map((item) => (
                          <div className="order-line" key={item.id}>
                            <span>{item.product_name} × {item.quantity}</span>
                            <strong>{formatNaira(Number(item.unit_price_naira) * item.quantity)}</strong>
                          </div>
                        ))}
                      </div>
                      <div className="order-card-footer">
                        <span>{new Date(order.created_at).toLocaleString()}</span>
                        <strong>{formatNaira(order.total_naira)}</strong>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        <div className="dashboard-actions dashboard-footer-actions">
          <button type="button" className="secondary-button" onClick={onBackToCatalogue} disabled={signingOut}>← Back to student catalogue</button>
          <button type="button" className="danger-button" onClick={() => void handleSignOut()} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </div>
    </section>
  )
}

export default RetailerDashboard
