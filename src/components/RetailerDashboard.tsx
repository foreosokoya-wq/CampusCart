import { useState } from 'react'
import { supabase } from '../lib/supabase'

interface RetailerDashboardProps {
  email: string
  onBackToCatalogue: () => void
}

function RetailerDashboard({
  email,
  onBackToCatalogue,
}: RetailerDashboardProps) {
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSignOut() {
    setSigningOut(true)
    setError(null)

    const { error: signOutError } = await supabase.auth.signOut()

    if (signOutError) {
      setError('Unable to sign out right now. Please try again.')
      setSigningOut(false)
      return
    }

    setSigningOut(false)
  }

  return (
    <section
      className="dashboard-shell"
      aria-labelledby="retailer-dashboard-heading"
    >
      <div className="panel-card">
        <div className="dashboard-header">
          <div>
            <span className="eyebrow">Protected Area</span>
            <h1 id="retailer-dashboard-heading" className="panel-title">
              Retailer dashboard
            </h1>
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

        <div className="dashboard-notice">
          <strong>Dashboard shell ready</strong>
          <p>
            Product management, stock updates, and incoming order handling will
            be added in upcoming milestones.
          </p>
        </div>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="dashboard-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onBackToCatalogue}
            disabled={signingOut}
          >
            ← Back to student catalogue
          </button>
          <button
            type="button"
            className="danger-button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>
    </section>
  )
}

export default RetailerDashboard
