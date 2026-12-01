// Server only: sending accounts (Gmail, Outlook or any SMTP mailbox) for "Send now".
// Passwords are app passwords, stored encrypted with MAIL_SECRET (Vercel) and never sent to the browser.
import crypto from 'crypto'

export const PROVIDERS = {
  gmail: { label: 'Gmail', host: 'smtp.gmail.com', port: 465 },
  outlook: { label: 'Outlook / Hotmail / Microsoft 365', host: 'smtp.office365.com', port: 587 },
  yahoo: { label: 'Yahoo', host: 'smtp.mail.yahoo.com', port: 465 },
  zoho: { label: 'Zoho', host: 'smtp.zoho.com', port: 465 },
}

function key() {
  const s = process.env.MAIL_SECRET
  if (!s || s.length < 16) return null
  return crypto.createHash('sha256').update(s).digest()
}

export function canStore() { return Boolean(key()) }

export function encrypt(text) {
  const k = key()
  if (!k) throw new Error('MAIL_SECRET is not set in Vercel')
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', k, iv)
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()])
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.')
}

export function decrypt(blob) {
  const k = key()
  if (!k) throw new Error('MAIL_SECRET is not set in Vercel')
  const [iv, tag, enc] = String(blob).split('.').map((x) => Buffer.from(x, 'base64'))
  const d = crypto.createDecipheriv('aes-256-gcm', k, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8')
}

export async function makeTransport({ host, port, user, pass }) {
  const nodemailer = (await import('nodemailer')).default
  return nodemailer.createTransport({ host, port, secure: Number(port) === 465, auth: { user, pass } })
}

// The account set in Vercel (GMAIL_USER + GMAIL_APP_PASSWORD), if any
export function envAccount() {
  const user = process.env.GMAIL_USER, pass = process.env.GMAIL_APP_PASSWORD
  return user && pass ? { id: 'env', email: user, display_name: null, host: PROVIDERS.gmail.host, port: PROVIDERS.gmail.port, pass } : null
}
