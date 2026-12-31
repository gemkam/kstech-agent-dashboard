'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { addMailAccount, removeMailAccount, saveMyProfile, deleteMyProfile } from '../actions'

const HELP = {
  gmail: ['Turn on 2-Step Verification in your Google account.', 'Open Google App passwords (button below) and create one, any name.', 'Copy the 16 letters and paste them here. Your normal Gmail password does not work.'],
  yahoo: ['Yahoo: Account security > Generate app password.', 'Paste it here.'],
  zoho: ['Zoho: Security > App passwords > Generate.', 'Paste it here.'],
  outlook: ['Microsoft blocks password sign-in for many Outlook and Hotmail accounts, so this may not connect.', 'If it fails, use a Gmail address.'],
  other: ['Company email: ask your email provider for the SMTP server and port (usually 465 or 587).'],
}

// Connect an email: address + app password, then a clear permission step before anything is saved
export function MyEmail({ mail, onChanged, compact = false }) {
  const [open, setOpen] = useState(false)
  const [ask, setAsk] = useState(false)
  const [f, setF] = useState({ provider: 'gmail', email: '', password: '', host: '', port: '465' })
  const [msg, setMsg] = useState('')
  const [good, setGood] = useState(false)
  const [pending, start] = useTransition()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const accounts = mail?.accounts || []
  if (compact && (!mail || mail.failed || accounts.length > 0)) return null

  const begin = (provider) => { setF({ ...f, provider, password: '' }); setOpen(true); setAsk(false); setMsg('') }
  const close = () => { setOpen(false); setAsk(false); setF({ ...f, password: '' }) }
  function allow() {
    setMsg('')
    start(async () => {
      const r = await addMailAccount({ ...f, purpose: 'any', consent: true }).catch(() => ({ error: 'Could not connect right now. Try again.' }))
      if (r?.error) { setGood(false); setMsg(r.error); setAsk(false); return }
      setGood(true); setMsg(`Connected ${f.email.trim()}. Emails you approve now go from this address.`)
      setF({ ...f, email: '', password: '' }); setOpen(false); setAsk(false); onChanged()
    })
  }
  function remove(a) {
    if (!window.confirm(`Disconnect ${a.email}? Emails cannot be sent from it until you connect it again.`)) return
    start(async () => {
      const r = await removeMailAccount({ id: a.id })
      setGood(!r?.error); setMsg(r?.error || `Disconnected ${a.email}.`); onChanged()
    })
  }

  return (
    <section className="panel email-accounts">
      <h2>{compact ? 'Connect your email' : 'My email'}</h2>
      <p className="muted small">Your emails go from your own address, and replies come to your own inbox. Nothing is sent until you approve it.</p>
      {!compact && accounts.length > 0 && (
        <ul className="acct-list">
          {accounts.map((a) => (
            <li key={a.id}><strong>{a.email}</strong>
              <button type="button" className="link-btn small" disabled={pending} onClick={() => remove(a)}>Disconnect</button></li>
          ))}
        </ul>
      )}
      {mail?.failed && <p className="error">Could not load your email. Reload the page.</p>}
      {mail && !mail.failed && !mail.canAdd && <p className="error">Email connection is not switched on yet. Contact KS Tech.</p>}

      {!open && (
        <div className="settings-row">
          <button type="button" className="btn btn-primary" onClick={() => begin('gmail')}>Connect Gmail</button>
          <button type="button" className="btn btn-quiet" onClick={() => begin('other')}>Other email</button>
        </div>
      )}

      {open && !ask && (
        <form className="acct-form" onSubmit={(e) => { e.preventDefault(); setMsg(''); setAsk(true) }}>
          {f.provider !== 'gmail' && (
            <select value={f.provider} onChange={set('provider')} aria-label="Email provider">
              <option value="other">Company email</option><option value="yahoo">Yahoo</option><option value="zoho">Zoho</option><option value="outlook">Outlook / Hotmail</option>
            </select>
          )}
          <input type="email" required value={f.email} onChange={set('email')} placeholder={f.provider === 'gmail' ? 'yourname@gmail.com' : 'Email address'} aria-label="Email address" autoComplete="off" autoCapitalize="none" />
          <input type="password" required value={f.password} onChange={set('password')} placeholder="App password" aria-label="App password" autoComplete="new-password" />
          {f.provider === 'other' && (
            <span className="inline-fields">
              <input required value={f.host} onChange={set('host')} placeholder="SMTP server, e.g. mail.yourcompany.com" aria-label="SMTP server" autoCapitalize="none" />
              <input required value={f.port} onChange={set('port')} placeholder="Port" aria-label="Port" inputMode="numeric" style={{ maxWidth: '6rem' }} />
            </span>
          )}
          <ol className="sub how-to">{HELP[f.provider].map((h) => <li key={h}>{h}</li>)}</ol>
          {f.provider === 'gmail' && <a className="link-btn small" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Open Google App passwords</a>}
          <div className="edit-actions">
            <button type="submit" className="btn btn-primary">Continue</button>
            <button type="button" className="link-btn small" onClick={close}>Cancel</button>
          </div>
        </form>
      )}

      {open && ask && (
        <div className="permission" role="group" aria-label="Permission">
          <h3>Allow KS Tech Leads to use {f.email.trim()}?</h3>
          <ul className="small">
            <li>Send the emails you approve, from this address</li>
            <li>Check the inbox for replies and bounces from companies you emailed</li>
            <li>Keep the app password encrypted, until you disconnect</li>
          </ul>
          <p className="sub">You can disconnect any time in Settings.</p>
          <div className="settings-row">
            <button type="button" className="btn btn-primary" disabled={pending} onClick={allow}>{pending ? 'Connecting...' : 'Allow'}</button>
            <button type="button" className="btn btn-quiet" disabled={pending} onClick={close}>Do not allow</button>
          </div>
        </div>
      )}
      {msg && <p className={good ? 'ok' : 'error'} role="status">{msg}</p>}
    </section>
  )
}

export function MyProfile({ owner, niches = [] }) {
  const router = useRouter()
  const [f, setF] = useState(owner)
  const [msg, setMsg] = useState('')
  const [good, setGood] = useState(false)
  const [del, setDel] = useState(false)
  const [word, setWord] = useState('')
  const [pending, start] = useTransition()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  function save(e) {
    e.preventDefault()
    setMsg('')
    start(async () => {
      const r = await saveMyProfile(f)
      setGood(!r?.error); setMsg(r?.error || 'Profile saved. New emails use these details.')
      if (!r?.error) router.refresh()
    })
  }
  function remove() {
    setMsg('')
    start(async () => {
      const r = await deleteMyProfile({ confirm: word.trim() })
      if (r?.error) { setGood(false); setMsg(r.error) }
    })
  }
  return (
    <section className="panel">
      <h2>My profile</h2>
      <form className="acct-form" onSubmit={save}>
        <label className="field"><span>Full name</span><input required maxLength={80} value={f.name} onChange={set('name')} /></label>
        <label className="field"><span>Mobile number</span><input maxLength={30} inputMode="tel" value={f.phone} onChange={set('phone')} /></label>
        <label className="field"><span>Location</span><input required maxLength={80} value={f.location} onChange={set('location')} /></label>
        <label className="field"><span>Company name</span><input maxLength={120} value={f.company} onChange={set('company')} /></label>
        <label className="field"><span>What the company does</span><input maxLength={60} list="my-niches" value={f.niche} onChange={set('niche')} /></label>
        <datalist id="my-niches">{niches.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="edit-actions"><button className="btn btn-primary" type="submit" disabled={pending}>{pending && !del ? 'Saving...' : 'Save profile'}</button></div>
      </form>
      {!del ? (
        <button type="button" className="link-btn small danger-link" onClick={() => { setDel(true); setMsg('') }}>Delete my profile</button>
      ) : (
        <div className="permission">
          <h3>Delete everything?</h3>
          <p className="small">This deletes your leads, emails, files, connected email and login. It cannot be undone.</p>
          <label className="field"><span>Type DELETE to confirm</span><input value={word} onChange={(e) => setWord(e.target.value)} autoCapitalize="characters" autoComplete="off" /></label>
          <div className="settings-row">
            <button type="button" className="btn btn-danger" disabled={pending || word.trim() !== 'DELETE'} onClick={remove}>{pending ? 'Deleting...' : 'Delete my profile'}</button>
            <button type="button" className="btn btn-quiet" disabled={pending} onClick={() => { setDel(false); setWord('') }}>Keep it</button>
          </div>
        </div>
      )}
      {msg && <p className={good ? 'ok' : 'error'} role="status">{msg}</p>}
    </section>
  )
}
