import { useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../lib/supabase'

interface RetailerSignInProps {
  onBackToCatalogue: () => void
}

function RetailerSignIn({ onBackToCatalogue }: RetailerSignInProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password) {
      setError('Please enter both your email address and password.')
      return
    }

    setSubmitting(true)
    setError(null)

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    })

    if (signInError) {
      setError(
        signInError.message === 'Invalid login credentials'
          ? 'Invalid email or password. Please try again.'
          : 'Unable to sign in right now. Please check your details and try again.',
      )
      setSubmitting(false)
      return
    }

    setPassword('')
    setSubmitting(false)
  }

  return (
    <section className="auth-shell" aria-labelledby="retailer-signin-heading">
      <div className="panel-card">
        <span className="eyebrow">Retailer Access</span>
        <h1 id="retailer-signin-heading" className="panel-title">
          Retailer sign in
        </h1>
        <p className="panel-copy">
          Sign in with your store account to access the CampusCart retailer
          dashboard.
        </p>

        <form className="auth-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="field">
            <label htmlFor="retailer-email" className="field-label">
              Email address
            </label>
            <input
              id="retailer-email"
              name="email"
              type="email"
              className="field-input"
              autoComplete="email"
              placeholder="retailer@campus.edu"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="retailer-password" className="field-label">
              Password
            </label>
            <input
              id="retailer-password"
              name="password"
              type="password"
              className="field-input"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={submitting}
              required
            />
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="primary-button button-full"
            disabled={submitting}
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <button
          type="button"
          className="text-button back-link"
          onClick={onBackToCatalogue}
          disabled={submitting}
        >
          ← Back to student catalogue
        </button>
      </div>
    </section>
  )
}

export default RetailerSignIn
