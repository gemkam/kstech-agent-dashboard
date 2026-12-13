'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

export default function InstallApp() {
  const [prompt, setPrompt] = useState(null)
  const [installed, setInstalled] = useState(true)
  const [help, setHelp] = useState(null)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
    setInstalled(standalone)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
    const onPrompt = (e) => { e.preventDefault(); setPrompt(e) }
    const onInstalled = () => { setPrompt(null); setInstalled(true) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return null

  async function install() {
    if (prompt) {
      prompt.prompt()
      try { await prompt.userChoice } catch (e) {}
      setPrompt(null)
      return
    }
    const ua = navigator.userAgent
    const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (ios) setHelp(['Open this page in Safari and tap the Share button (square with arrow).', 'Scroll down and tap Add to Home Screen.', 'Tap Add. KS Tech Leads is now on your home screen.'])
    else if (/Android/i.test(ua)) setHelp(['Tap the ⋮ menu in Chrome (top right).', 'Tap Install app or Add to Home screen.', 'Tap Install.'])
    else setHelp(['Open this page in Chrome or Edge.', 'Click the install icon at the right end of the address bar (or menu ⋮ then Install KS Tech Leads).', 'Click Install. It opens in its own window with a desktop shortcut.'])
  }

  return (
    <>
      <button type="button" className="install-app" onClick={install} aria-label="Install the KS Tech Leads app">
        <img src="/icon-192.png" alt="" width="16" height="16" />
        Install
      </button>
      {help && createPortal(
        <div className="install-help" onClick={(e) => { if (e.target === e.currentTarget) setHelp(null) }}>
          <div className="install-card">
            <div className="install-head">
              <img src="/icon-192.png" alt="" width="48" height="48" />
              <div><strong>Install KS Tech Leads</strong><div className="muted">Opens like a normal app.</div></div>
            </div>
            <ol>{help.map((s) => <li key={s}>{s}</li>)}</ol>
            <button type="button" className="btn" onClick={() => setHelp(null)}>Got it</button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
