'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

// Short usernames for sign in. Anything with an @ is used as an email as before.
const USERNAMES = {
  kamran: 'kzstech000@gmail.com',
  demo: 'demo@kstech.om',
}
const toEmail = (v) => {
  const t = String(v || '').trim()
  return t.includes('@') ? t : (USERNAMES[t.toLowerCase()] || `${t.toLowerCase()}@kstech.om`)
}

function LoginForm() {
  const params = useSearchParams()
  const [mode, setMode] = useState(params.get('create') ? 'create' : 'signin') // 'signin' | 'forgot' | 'create'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(params.get('link') === 'expired' ? 'That reset link has expired or was already used. Ask for a new one.' : '')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSignIn(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email: toEmail(email), password })
    setLoading(false)
    if (error) {
      setError('Username or password is incorrect. Check both and try again.')
      return
    }
    // full page load, so nothing from another person's session stays on this device's screen
    window.location.assign('/dashboard')
  }

  const [p, setP] = useState({ name: '', phone: '', location: '', email: '', password: '', company: '', niche: '' })
  const setField = (k) => (e) => setP({ ...p, [k]: e.target.value })

  async function handleCreate(e) {
    e.preventDefault()
    setError('')
    if (p.password.length < 8) { setError('Use at least 8 characters for the password.'); return }
    setLoading(true)
    const supabase = createClient()
    const mail = p.email.trim().toLowerCase()
    const { data, error } = await supabase.rpc('create_profile', {
      p_email: mail, p_password: p.password, p_name: p.name, p_phone: p.phone,
      p_location: p.location, p_company: p.company, p_niche: p.niche,
    })
    if (error || data !== 'ok') {
      setLoading(false)
      setError({
        exists: 'This email already has a profile. Go back and sign in.',
        bad_email: 'Check the email address.',
        bad_password: 'Use 8 to 72 characters for the password.',
        no_name: 'Enter your full name.',
        busy: 'Many people are signing up right now. Try again in an hour.',
      }[data] || (error?.code === 'PGRST202' ? 'Creating profiles is not switched on yet. Please check back soon.' : 'Could not create the profile. Try again.'))
      return
    }
    const { error: inErr } = await supabase.auth.signInWithPassword({ email: mail, password: p.password })
    if (inErr) { setLoading(false); setMode('signin'); setEmail(mail); setError('Your profile is ready. Sign in with your email and password.'); return }
    window.location.assign('/dashboard')
  }

  async function handleForgot(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/account?reset=1`,
    })
    setLoading(false)
    if (error && /rate|many/i.test(error.message || '')) {
      setError('Too many requests. Wait a few minutes and try again.')
      return
    }
    // Same message whether or not the email exists, so accounts cannot be guessed
    setSent(true)
  }

  return (
    <main className="login">
      <div className="login-card">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">KS</span>
          <span className="brand-name">KS Tech Leads</span>
        </div>

        {mode === 'create' ? (
          <>
            <h1>Create your profile</h1>
            <p className="muted">Find companies, send your emails and follow the replies. You connect your email in the next step.</p>
            <form onSubmit={handleCreate} className="login-form">
              <fieldset>
                <legend>About you</legend>
                <label>Full name<input required maxLength={80} autoComplete="name" value={p.name} onChange={setField('name')} /></label>
                <label>Mobile number<input required maxLength={30} type="tel" autoComplete="tel" value={p.phone} onChange={setField('phone')} /></label>
                <label>Location<input required maxLength={80} placeholder="e.g. Ruwi, Muscat, Oman" value={p.location} onChange={setField('location')} /></label>
              </fieldset>
              <fieldset>
                <legend>Your company</legend>
                <label>Company name (leave empty if you are looking for a job)<input maxLength={120} autoComplete="organization" value={p.company} onChange={setField('company')} /></label>
                <label>What the company does<input maxLength={60} placeholder="e.g. pest control" value={p.niche} onChange={setField('niche')} /></label>
              </fieldset>
              <fieldset>
                <legend>Your login</legend>
                <label>Email<input required type="email" autoComplete="username" autoCapitalize="none" value={p.email} onChange={setField('email')} /></label>
                <label>New password (8 characters or more)<input required type="password" minLength={8} autoComplete="new-password" value={p.password} onChange={setField('password')} /></label>
              </fieldset>
              {error && <p className="error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Creating...' : 'Create profile'}</button>
            </form>
            <button type="button" className="link-btn small center-link" onClick={() => { setMode('signin'); setError('') }}>I already have a profile</button>
          </>
        ) : mode === 'signin' ? (
          <>
            <h1>Sign in to your lead dashboard</h1>
            <p className="muted">See the businesses we found for you, what was sent, and who replied.</p>
            <form onSubmit={handleSignIn} className="login-form">
              <label>
                Username or email
                <input type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label>
                Password
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Signing in...' : 'Sign in'}
              </button>
            </form>
            <button type="button" className="link-btn small center-link" onClick={() => { setMode('forgot'); setError(''); setSent(false) }}>
              Forgot password?
            </button>
            <button type="button" className="btn btn-quiet login-create" onClick={() => { setMode('create'); setError('') }}>
              Create profile
            </button>
          </>
        ) : (
          <>
            <h1>Reset your password</h1>
            {sent ? (
              <p className="muted" role="status">
                If {email.trim()} has an account, a reset link is on its way. Open it on this device. Check spam if it does not arrive in a few minutes.
              </p>
            ) : (
              <>
                <p className="muted">Enter your email and we will send you a link to set a new password.</p>
                <form onSubmit={handleForgot} className="login-form">
                  <label>
                    Email
                    <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                  </label>
                  {error && <p className="error" role="alert">{error}</p>}
                  <button type="submit" className="btn btn-primary" disabled={loading}>
                    {loading ? 'Sending...' : 'Send reset link'}
                  </button>
                </form>
              </>
            )}
            <button type="button" className="link-btn small center-link" onClick={() => { setMode('signin'); setError('') }}>
              Back to sign in
            </button>
          </>
        )}
        <p className="fine">Need help? Contact KS Tech LLC on +968 9731 2049.</p>
      </div>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}
