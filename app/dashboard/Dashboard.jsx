'use client'

import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import InstallApp from '@/app/InstallApp'
import { MyEmail, MyProfile } from './MyProfile'
import { emailMatch } from '@/lib/emailMatch'
import { AUDIENCES, BUYER_TYPES, MAX_TYPES, PER_TYPE, PER_TYPE_OPTIONS, IT_SERVICES, mergeTargets } from '@/lib/liveSearch'
import { estimateSize, PORTFOLIO_SIZES } from '@/lib/companySize'
import { COUNTRIES, DEFAULT_COUNTRY, countryOf, cvFormatFor, phoneInCountry, DIRECT_COUNTRIES, PORTAL_COUNTRIES, directApply } from '@/lib/countries'
import { targetsForRole } from '@/lib/roleTargets'
// your own resumes always go out under your name, whichever resume is used
const OWNER_NAME = 'Kamran Zia Siddiquee'
const OWNER_PHONE = '+968 9731 2049'
const OWNER_LOCATION = 'Al Khuwair, Muscat, Oman'
// Who this dashboard sends as: null = KS Tech (Kamran), else the person who made this profile
const OwnerCtx = createContext(null)
function useMe() {
  const o = useContext(OwnerCtx)
  return { own: Boolean(o), name: o ? o.name : OWNER_NAME, phone: o ? o.phone : OWNER_PHONE, location: o ? o.location : OWNER_LOCATION }
}
import { FORMATS as CV_FORMATS } from '@/lib/cv/formats'
import { isResumeMsg } from '@/lib/msgKind'
import {
  listCandidates,
  addCandidate,
  updateCandidate,
  removeCandidate,
  getSeen,
  markSeen,
  forgetSeen,
  addCompany,
  clearLeads,
  updateLead,
  reviewOutreach,
  rescueToResume,
  markSent,
  sendEmailNow,
  mailReady,
  addMailAccount,
  removeMailAccount,
  setSenderName,
  rewriteFileEmails,
  checkReplies,
  rejectApproved,
  sendFollowup,
  updateLeadEmail,
  startAgentRun,
  finishAgentRun,
  demoAction,
  demoSend,
  clientMarkSent,
  demoSetArea,
  setSearchRadius,
  demoExpand,
  switchDemo,
  completeFollowup,
  setDoNotContact,
  clearDuplicate,
  saveMailboxSetup,
  setBaseArea,
  checkDuplicates,
  addLead,
  addDraft,
  setResult,
  addFoundLeads,
} from '../actions'

const STATUS = {
  new: 'New',
  approved: 'Approved',
  contacted: 'Contacted',
  replied: 'Replied',
  meeting: 'Meeting',
  won: 'Won',
  lost: 'Lost',
  skipped: 'Skipped',
}
const STATUS_ORDER = ['new', 'approved', 'contacted', 'replied', 'meeting', 'won', 'lost', 'skipped']
const CONTACTED = ['contacted', 'replied', 'meeting', 'won', 'lost']
const REPLIED = ['replied', 'meeting', 'won']
const MEETING = ['meeting', 'won']
// Once a lead has replied or is closed, follow-ups stop
const CLOSED = ['replied', 'meeting', 'won', 'lost', 'skipped']
const FOLLOWUP_DAYS = 8
const CHANNEL = { email: 'Email', whatsapp: 'WhatsApp', call: 'Call', visit: 'Visit' }

// Guided demo: what each step says, which button moves it on, and the animation shown
const DEMO = {
  1: {
    label: 'Profile',
    title: 'Your company profile',
    text: 'We start by learning what you sell and who you want as customers. When you press Start agent, allow location so it searches near you first.',
    button: 'Start agent',
    action: 'find',
    anim: [
      'Reading your company profile',
      'Searching business listings in Al Khuwair and Ghubrah',
      'Searching Qurum, Bousher, Ghala and Ruwi',
      'Found 38 businesses, reading their customer reviews',
      'Checking which ones match your ideal customer',
      '6 businesses matched, saving them to your leads',
    ],
    target: 'sec-agent',
  },
  2: {
    label: 'Find',
    title: 'The agent found 6 businesses',
    text: 'Each lead shows why it fits: a problem spotted in its reviews that your service solves. Open any lead to see the details.',
    button: 'Write emails',
    action: 'draft',
    anim: [
      'Reading each business and its problem',
      'Writing a personalized email for each one',
      'Checking tone and length',
      'Saving drafts for your approval',
    ],
    target: 'sec-leads',
  },
  3: {
    label: 'Approve',
    title: 'You approve every email',
    text: 'Read each email, then approve, edit or reject it. Nothing is sent without your approval.',
    target: 'sec-approvals',
  },
  4: {
    label: 'Send',
    title: 'Approved emails are sent',
    text: 'Emails go out from your own company email address, so replies come straight to you.',
    button: 'Send approved emails',
    action: 'send',
    anim: ['Sending approved emails from your company email', 'Scheduling follow-ups for each business'],
    target: 'sec-approvals',
  },
  5: {
    label: 'Replies',
    title: 'Waiting for replies',
    text: 'The agent tracks who replies. Businesses that do not reply get a polite follow-up after three days.',
    button: 'Show 3 days later',
    action: 'replies',
    anim: ['Three days later', 'Checking replies'],
    target: 'sec-pipeline',
  },
  6: {
    label: 'Results',
    title: '2 businesses replied',
    text: 'Replies arrive in your inbox and show here. Follow-ups for the others are due today. You handle the conversations and close the deals.',
    button: 'Show 1 week later',
    action: 'results',
    anim: ['One week later', 'Updating your results'],
    target: 'sec-activity',
  },
  7: {
    label: 'Done',
    title: 'One week in: a meeting booked and a contract won',
    text: 'This is the full cycle: find, write, approve, send, follow up, close. It repeats every week with new businesses.',
    button: 'Restart demo',
    action: 'reset',
    target: 'sec-pipeline',
  },
}
const DEMO_STEPS = [1, 2, 3, 4, 5, 6]

// The other two demos reuse the same 6 steps with their own words
const DEMO_OVERRIDES = {
  quotes: {
    1: { title: 'Your quotes and enquiries', text: 'The agent reads your enquiry inbox and quote list, and finds every customer who asked for a price and went quiet.', button: 'Start agent',
         anim: ['Reading your enquiry inbox', 'Checking the last 30 days of quote requests', 'Found 14 quote requests', 'Checking which ones had no reply or no follow-up', '6 quotes need a follow-up, saving them'] },
    2: { label: 'Scan quotes', title: '6 quotes need a follow-up', text: 'Each one shows the quote, how long it has been silent, and why it is worth chasing. Open any of them for details.', button: 'Write follow-ups',
         anim: ['Reading each quote and customer', 'Writing a polite follow-up for each one', 'Checking tone and length', 'Saving follow-ups for your approval'] },
    3: { title: 'You approve every follow-up', text: 'Read each follow-up, then approve, edit or reject it. Nothing is sent without your approval.' },
    4: { title: 'Approved follow-ups are sent', text: 'Follow-ups go out from your own company email, so customers reply straight to you.', button: 'Send approved follow-ups',
         anim: ['Sending approved follow-ups from your company email', 'Scheduling a reminder for each customer'] },
    5: { title: 'Waiting for customers to reply', text: 'The agent tracks who replies. Customers who stay quiet get one more polite reminder after three days.' },
    6: { title: '2 customers replied', text: 'Replies arrive in your inbox and show here. You confirm the contract or book the site survey.' },
    7: { title: 'One week in: a contract confirmed and a site survey booked', text: 'No quote is forgotten any more. Every price you send gets followed up until the customer decides.' },
  },
  booking: {
    1: { title: 'Your enquiries', text: 'The agent reads WhatsApp, Instagram, website forms and missed calls, and finds everyone who asked about an appointment but did not book.', button: 'Start agent',
         anim: ['Reading WhatsApp and Instagram messages', 'Checking website forms and missed calls', 'Found 21 enquiries from the last 2 weeks', 'Checking who has not booked yet', '6 people did not book, saving them'] },
    2: { label: 'Scan enquiries', title: '6 people did not book', text: 'Each one shows what they asked about and why they are likely to book if you offer a time. Open any of them for details.', button: 'Write invitations',
         anim: ['Reading each enquiry', 'Offering two free times to each person', 'Checking tone and length', 'Saving invitations for your approval'] },
    3: { title: 'You approve every message', text: 'Read each booking invitation, then approve, edit or reject it. Nothing is sent without your approval.' },
    4: { title: 'Approved invitations are sent', text: 'Messages go out from your clinic WhatsApp, so people reply straight to you.', button: 'Send approved invitations',
         anim: ['Sending approved invitations from your clinic WhatsApp', 'Scheduling a reminder for each person'] },
    5: { title: 'Waiting for replies', text: 'The agent tracks who replies. People who stay quiet get one friendly reminder after three days.' },
    6: { title: '2 people replied', text: 'They picked a time. Your front desk confirms the appointment.' },
    7: { title: 'One week in: an appointment booked and a patient attended', text: 'Every enquiry gets an answer and a time. Fewer lost patients, fuller calendar.' },
  },
}

function getDemo(kind) {
  const extra = DEMO_OVERRIDES[kind]
  if (!extra) return DEMO
  const out = {}
  for (const k of Object.keys(DEMO)) out[k] = { ...DEMO[k], ...(extra[k] || {}) }
  return out
}

const STAGE_LABELS = {
  leadgen: ['Businesses found', 'Contacted', 'Replied', 'Meetings', 'Won'],
  quotes: ['Open quotes', 'Followed up', 'Replied', 'Site surveys', 'Contracts won'],
  booking: ['Enquiries', 'Invited', 'Replied', 'Booked', 'Attended'],
}

const DEMO_FROM = {
  leadgen: 'sales@gulffacility.example',
  quotes: 'sales@muscatlogistics.example',
  booking: 'Clinic WhatsApp +968 9000 0200',
}

const DEMO_TYPE_LABEL = { leadgen: 'Lead generation', quotes: 'Quote follow-up', booking: 'Booking' }
const SERVICE_KEYS = ['leadgen', 'quotes', 'booking']
const LANG_LABEL = { en: 'English', ar: 'Arabic', ur: 'Urdu' }
const RTL = ['ar', 'ur']

// Admin company list: demo companies are named by the service they show
function companyLabel(c) {
  if (!c.is_demo) return c.name
  return `Demo: ${DEMO_TYPE_LABEL[c.demo_kind] || 'Lead generation'}`
}

// When a lead has the same message in several languages, keep one per lead (English first)
function onePerLead(list) {
  const pick = {}
  for (const o of list) {
    const cur = pick[o.lead_id]
    if (!cur || ((o.language || 'en') === 'en' && (cur.language || 'en') !== 'en')) pick[o.lead_id] = o
  }
  return list.filter((o) => pick[o.lead_id] === o)
}
const LEADS_OPTIONS = [5, 10, 20, 25]
const RADIUS_OPTIONS = [5, 10, 15, 20, 25, 35, 45, 55, 65, 75, 85, 95, 100]
const TOWN_BANDS = [[5, 'Al Khuwair and Qurum'], [10, 'Ghala and Azaiba'], [20, 'Seeb and Al Mawaleh'], [35, 'Al Khoud and Al Amerat'],
  [55, 'Barka and Al Amerat'], [75, 'Quriyat and Samail'], [95, 'Nakhal and Al Musanaah']]
const RADIUS_TOWNS = Object.fromEntries(RADIUS_OPTIONS.map((km) => [km, [...TOWN_BANDS].reverse().find(([k]) => k <= km)[1]]))

function fmtDate(value) {
  if (!value) return ''
  const d = new Date(value)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function timeAgo(value) {
  if (!value) return ''
  const mins = Math.round((Date.now() - new Date(value).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs} h ago`
  return fmtDate(value)
}

function pct(part, whole) {
  if (!whole) return 0
  return Math.round((part / whole) * 100)
}

// Ask the browser for the viewer's location and turn it into an area name.
// Used on screen only; nothing about the location is saved.
async function detectArea() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return null
  const pos = await new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    )
  })
  if (!pos) return null
  try {
    const { latitude, longitude } = pos.coords
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
    )
    const d = await res.json()
    const area = d.locality || d.city || ''
    const city = d.city && d.city !== area ? d.city : d.principalSubdivision || ''
    const name = [area, city].filter(Boolean).join(', ')
    return name ? { area: area || city, label: name, lat: latitude, lon: longitude } : null
  } catch {
    const { latitude, longitude } = pos.coords
    return { area: 'Muscat', label: 'Your location', lat: latitude, lon: longitude }
  }
}

function getDemoStep(leads, outreach) {
  if (leads.length === 0) return 1
  const has = (s) => outreach.some((o) => o.status === s)
  if (leads.some((l) => MEETING.includes(l.status))) return 7
  if (has('replied')) return 6
  if (has('draft')) return 3
  if (has('approved')) return 4
  if (has('sent')) return 5
  return 2
}

export default function Dashboard(props) {
  return <OwnerCtx.Provider value={props.owner || null}><DashboardView {...props} /></OwnerCtx.Provider>
}

function DashboardView({
  owner = null, isAdmin, userEmail, clients, demoClients = [], client, leads: allLeads, outreach: allOutreach, followups: allFollowups,
  visitCounts, today, latestRun, events, sentTotal, firstSentAt, mailbox,
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState(null)
  const [anim, setAnim] = useState(null) // { steps: [], i: 0 }
  const [demoError, setDemoError] = useState('')
  const [emailFor, setEmailFor] = useState(null) // lead id, or 'all'
  const [place, setPlace] = useState(null) // { area, label } from the viewer's location, demo only
  const [leadsWanted, setLeadsWanted] = useState(10)
  const [radius, setRadius] = useState(RADIUS_OPTIONS.includes(client.search_radius_km) ? client.search_radius_km : 5)
  // Country the agent searches in (kept on this device). Oman is the default.
  const [country, setCountryState] = useState(DEFAULT_COUNTRY)
  // every visit starts in Oman: another country is used only when you pick it again (no surprise Dubai searches)
  useEffect(() => { try { localStorage.removeItem(`kst-country-${client.id}`) } catch { /* ignore */ } }, [client.id])
  const setCountry = (c) => { setCountryState(c); try { localStorage.setItem(`kst-country-${client.id}`, c) } catch { /* ignore */ } }
  const [reviewStep, setReviewStep] = useState(null) // a finished step the viewer tapped to look at again
  const [radiusNote, setRadiusNote] = useState('')
  const [adding, setAdding] = useState(false)
  const [live, setLive] = useState({ status: 'idle', items: [], where: '' }) // live map search results
  const lastSearch = useRef('')
  // Resume or company portfolio to send with this search's emails (kept on this device)
  // Two separate files: the resume and the company profile. One is active for searches at a time.
  const [files, setFiles] = useState({ resume: null, portfolio: null })
  const [fileKind, setFileKindState] = useState('resume')
  const fkey = (k) => `kst-file-${client.id}-${k}`
  useEffect(() => {
    try {
      const next = { resume: null, portfolio: null }
      for (const k of ['resume', 'portfolio']) { const a = JSON.parse(localStorage.getItem(fkey(k)) || 'null'); if (a?.url) next[k] = a }
      const old = JSON.parse(localStorage.getItem(`kst-file-${client.id}`) || 'null') // one-file version
      if (old?.url && !next[old.kind]) { next[old.kind] = old; localStorage.setItem(fkey(old.kind), JSON.stringify(old)); localStorage.removeItem(`kst-file-${client.id}`) }
      setFiles(next)
      const k = localStorage.getItem(`kst-file-${client.id}-active`)
      if (k === 'resume' || k === 'portfolio') setFileKindState(k)
    } catch { /* ignore */ }
  }, [client.id])
  const setFileKind = (k) => { setFileKindState(k); try { localStorage.setItem(`kst-file-${client.id}-active`, k) } catch { /* ignore */ } }
  // job search never runs in a portal-only country (emailed CVs get no reply there): back to Oman
  useEffect(() => { if (fileKind === 'resume' && !directApply(country)) setCountryState(DEFAULT_COUNTRY) }, [fileKind, country])
  const attachment = files[fileKind] ? { ...files[fileKind], kind: fileKind } : null
  const setAttachment = (a) => {
    const k = a?.kind || fileKind
    setFiles((f) => ({ ...f, [k]: a ? { ...a, kind: k } : null }))
    try { a ? localStorage.setItem(fkey(k), JSON.stringify({ ...a, kind: k })) : localStorage.removeItem(fkey(k)) } catch { /* ignore */ }
  }
  const searchCtrl = useRef(null) // lets the Stop button cancel a running map search

  const isDemo = client.is_demo
  const kind = client.demo_kind || 'leadgen'
  const services = SERVICE_KEYS.filter((k) => (client.services || ['leadgen']).includes(k))
  const [service, setService] = useState(services[0] || 'leadgen')

  // Real companies: show one service at a time (lead generation, quote follow-up, booking)
  const leads = useMemo(
    () => (isDemo ? allLeads : allLeads.filter((l) => (l.service || 'leadgen') === service)),
    [allLeads, isDemo, service]
  )
  const shownIds = useMemo(() => new Set(leads.map((l) => l.id)), [leads])
  const outreach = useMemo(() => allOutreach.filter((o) => shownIds.has(o.lead_id)), [allOutreach, shownIds])
  const followups = useMemo(() => allFollowups.filter((f) => shownIds.has(f.lead_id)), [allFollowups, shownIds])
  const serviceCounts = useMemo(() => {
    const c = {}
    for (const l of allLeads) c[l.service || 'leadgen'] = (c[l.service || 'leadgen'] || 0) + 1
    return c
  }, [allLeads])

  const DEMO = getDemo(isDemo ? kind : 'leadgen')
  const stageLabels = STAGE_LABELS[isDemo ? kind : service]
  const demoStep = isDemo ? getDemoStep(leads, outreach) : null
  const show = (minStep) => !isDemo || demoStep >= minStep

  const liveRunning = latestRun?.status === 'running'
  const running = Boolean(anim) || liveRunning

  // Refresh every 15 s while a real run is live, so clients see progress
  useEffect(() => {
    if (!liveRunning) return
    const t = setInterval(() => router.refresh(), 15000)
    return () => clearInterval(t)
  }, [liveRunning, router])

  // Keep numbers fresh: refresh every 30 s while the tab is visible
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && !anim) router.refresh()
    }, 30000)
    return () => clearInterval(t)
  }, [router, anim])

  // In the demo, bring the section for the current step into view
  useEffect(() => {
    if (!isDemo || anim) return
    const id = DEMO[demoStep]?.target
    const el = id && document.getElementById(id)
    if (el && demoStep > 1) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [isDemo, demoStep, anim])

  async function runDemoStep() {
    const step = DEMO[demoStep]
    if (!step?.action) return
    setDemoError('')

    let steps = step.anim || []
    let here = place
    let livePromise = null
    if (step.action === 'find' && kind === 'leadgen') {
      setAnim({ steps: ['Checking your location (allow it so the agent searches near you)'], i: 0 })
      here = await detectArea()
      if (here) setPlace(here)
      const area = here?.area || 'Muscat'
      livePromise = runLiveSearch(here, radius)
      steps = [
        'Reading your company profile',
        here ? `Your location: ${here.label}` : 'Location not shared, searching across Muscat',
        radius ? `Searching up to +${radius} km around ${area}` : `Searching business listings near ${area}`,
        'Searching nearby areas across Muscat',
        'Found 38 businesses, reading their customer reviews',
        '6 businesses matched, saving them to your leads',
      ]
    }

    for (let i = 0; i < steps.length; i++) {
      setAnim({ steps, i })
      await new Promise((r) => setTimeout(r, step.action === 'find' ? 2000 : 1600))
    }
    if (livePromise) {
      const found = await livePromise
      setAnim({ steps: [found > 0 ? `${found} real businesses found near you, showing them live` : 'Live search finished'], i: 0 })
      await new Promise((r) => setTimeout(r, 1400))
    }
    const res = await demoAction(step.action, client.id)
    if (!res?.error && step.action === 'find' && kind === 'leadgen' && here?.area) {
      await demoSetArea(here.area, client.id)
    }
    if (!res?.error && step.action === 'reset') { setPlace(null); setLive({ status: 'idle', items: [], where: '' }) }
    setAnim(null)
    if (res?.error) setDemoError(res.error)
    router.refresh()
  }

  // Real search of public map listings (OpenStreetMap). Demo: shown only. Admin: pick results to save as leads.
  // text: optional, e.g. "find clinics near Al Khuwair +10 km". here: a known point (demo location).
  async function runLiveSearch(here, km, text = '') {
    const lib = await import('@/lib/liveSearch')
    const cc = isDemo ? DEFAULT_COUNTRY : country
    const abroad = cc !== DEFAULT_COUNTRY
    const cName = countryOf(cc).name
    const phoneOk = (p) => abroad ? phoneInCountry(p, cc) : lib.omanPhoneOk(p)
    const q = lib.parseQuery(text)
    const dist = q.km ?? km ?? 0  // outside Oman the distance is measured from the country's main city
    if (q.km != null && RADIUS_OPTIONS.includes(q.km)) setRadius(q.km)
    searchCtrl.current?.abort()
    const ctrl = new AbortController()
    searchCtrl.current = ctrl
    const signal = ctrl.signal
    const searchLabel = `${cName}: ${q.label[0].toUpperCase() + q.label.slice(1)}${q.place ? ` near ${q.place}` : ''}${dist ? ` +${dist} km` : ''}`
    const startedAt = Date.now()
    setLive({ status: 'loading', items: [], where: q.place || here?.label || client.base_area || 'your area', label: q.label, km: dist, startedAt })

    let runId = null
    const realRun = isAdmin && !isDemo
    if (realRun) {
      const r = await startAgentRun({ clientId: client.id, step: `${DEMO_TYPE_LABEL[service]}: searching ${q.label}${q.place ? ` near ${q.place}` : ''}${dist ? ` (+${dist} km)` : ''}` })
      runId = r?.runId || null
      router.refresh()
    }
    const finish = async (summary) => {
      if (realRun && runId) { await finishAgentRun({ runId, clientId: client.id, summary }); router.refresh() }
    }

    try {
      let point = null
      if (q.place) {
        point = await lib.geocode(q.place, cc)
        if (!point) {
          setLive({ status: 'noplace', items: [], where: q.place, label: q.label, km: dist, startedAt, endedAt: Date.now() })
          await finish(`Place "${q.place}" not found on the map`)
          return 0
        }
      } else if (abroad) {
        // another country: start from its main city (your own location and base area are in Oman)
        point = await lib.geocode(countryOf(cc).city, cc).catch(() => null)
        if (!point) {
          setLive({ status: 'noplace', items: [], where: cName, label: q.label, km: dist, startedAt, endedAt: Date.now() })
          await finish(`${cName} could not be found on the map`)
          return 0
        }
      } else if (here?.lat != null) {
        point = here
      } else if (!isDemo && client.base_area) {
        point = await lib.geocode(client.base_area)
      }
      if (!point) {
        const mine = await detectArea()
        point = mine?.lat != null ? mine : null
      }
      const fallback = !point
      if (fallback) point = { lat: 23.5880, lon: 58.4060, label: 'Al Khuwair, Muscat' }
      const where = fallback ? 'Al Khuwair, Muscat (location not shared)' : point.label

      // "Find customers for": 2 per buyer type (e.g. 4 types = 8 leads). Other searches: the number chosen.
      // Fresh data every time: skip businesses this company has already been shown or saved
      const seen = !isDemo && isAdmin ? ((await getSeen({ clientId: client.id })) || {}) : {}
      const seenKeys = new Set(seen.keys || [])
      const seenEmails = new Set(seen.emails || [])
      const usedEmail = (e) => Boolean(e) && seenEmails.has(String(e).trim().toLowerCase())
      const fresh = (list) => list.filter((b) => !seenKeys.has(lib.nameKey(b.name)) && !usedEmail(b.email) && phoneOk(b.phone) && phoneOk(b.whatsapp) && (owner || !lib.neverShow(b)))
      const PER = q.per || lib.PER_TYPE
      const MIN_LEADS = q.targets ? q.targets.length * PER : leadsWanted
      const enough = (list) => (q.targets ? lib.pickPerType(list, PER).length : list.length) >= MIN_LEADS
      // Google Maps first when its key is set (fast, better coverage in Oman); the free map fills any gap
      const useGoogle = !isDemo && Boolean(q.targets) && await lib.googleAvailable()
      let gItems = null
      // Yellow Pages Oman: free, no key, real phone numbers. Searched once per run, merged with the map results
      const useYP = !isDemo && !abroad // Yellow Pages Oman lists Oman businesses only
      let ypItems = null
      const ypRound = async () => {
        const out = []
        const near = q.place || point.label.split(',')[0]
        const jobs = q.targets
          ? q.targets.map((t) => ({ words: t.label, label: t.label, why: t.why, score: t.score }))
          : [{ words: q.label === 'businesses' ? (text.replace(/\b(find|search|near|in|around|at)\b.*$/i, '').trim() || 'companies') : q.label, label: q.label === 'businesses' ? null : q.label }]
        let done = 0, failed = 0
        for (const j of jobs) {
          if (signal.aborted) break
          setLive((l) => ({ ...l, status: 'loading', step: `Yellow Pages: searching ${j.words} (${done} of ${jobs.length} done)` }))
          try {
            const got = fresh(await lib.searchYellowPages({ q: j.words, label: j.label, area: near, signal, pages: 2 }))
            for (const b of got) {
              if (out.some((x) => sameName(x.name) === sameName(b.name))) continue
              out.push(q.targets ? { ...b, audienceFor: q.audience, offer: j.why, score: j.score, target: j.label } : b)
            }
          } catch (e) { if (signal.aborted) break; failed++ }
          done++
        }
        if (failed && failed === jobs.length) setLive((l) => ({ ...l, step: 'Yellow Pages is busy right now, using the other sources' }))
        return out
      }
      const sameName = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '')
      const merge = (a, b) => {
        const seen = new Set(a.map((x) => sameName(x.name)))
        return [...a, ...b.filter((x) => !seen.has(sameName(x.name)))].sort((x, y) => y.score - x.score || x.km - y.km)
      }
      const googleRound = async (dist) => {
        const out = []
        let next = 0, done = 0, failed = 0, lastErr = null
        const near = q.place || point.label.split(',')[0]
        const worker = async () => {
          while (next < q.targets.length && !signal.aborted) {
            const t = q.targets[next++]
            setLive((l) => ({ ...l, status: 'loading', step: `Google Maps: searching ${t.label} (${done} of ${q.targets.length} done)` }))
            try {
              let found = []
              for (let page = 1; page <= 3 && !signal.aborted; page++) {
                const got = fresh(await lib.searchGoogle({ q: `${t.label} in ${near}, ${cName}`, lat: point.lat, lon: point.lon, km: dist, label: t.label, signal, page, country: cc }))
                found.push(...got)
                if (found.length >= PER + 4) break // enough new businesses for this audience; next page costs credits
              }
              for (const b of found) {
                if (out.some((x) => sameName(x.name) === sameName(b.name))) continue
                out.push({ ...b, audienceFor: q.audience, offer: t.why, score: t.score, target: t.label })
              }
            } catch (e) { if (signal.aborted) return; failed++; lastErr = e }
            done++
            setLive((l) => ({ ...l, items: [...out].sort((x, y) => y.score - x.score || x.km - y.km) }))
          }
        }
        await Promise.all([worker(), worker(), worker()])
        if (failed === q.targets.length) setLive((l) => ({ ...l, step: `Google Maps unavailable (${String(lastErr?.message || '').slice(0, 80)}), using the free map` }))
        return out.sort((x, y) => y.score - x.score || x.km - y.km)
      }

      // Search at one distance. Returns everything found there.
      const searchAt = async (dist) => {
        let items
        if (q.targets) {
          // Google once (first distance only, to save credits); enough leads there means no need for the slow free map
          if (useGoogle && !gItems) gItems = await googleRound(dist)
          if (useYP && !ypItems) ypItems = await ypRound()
          const gList = merge(gItems || [], ypItems || [])
          if (enough(gList) || signal.aborted) return gList
          // "customers for ...": small map requests, two at a time; every finished one shows its leads at once
          const classify = (found) => {
            const out = []
            for (const b of found) {
              const t = q.targets.find((x) => x.sel.some((one) => lib.matchSel(b.tags, one)))
              if (!t) continue
              const vague = !b.type || b.type === 'Business' || b.type === 'Office' || b.type === 'Company office'
              out.push({ ...b, type: vague ? t.label[0].toUpperCase() + t.label.slice(1) : b.type,
                audienceFor: q.audience, offer: t.why, score: t.score, target: t.label })
            }
            return out.sort((a, b) => b.score - a.score || a.km - b.km).slice(0, 300)
          }
          const sel = [...new Set(q.targets.flatMap((t) => t.sel))]
          setLive((l) => ({ ...l, status: 'loading', km: dist, step: `Searching ${q.targets.length} types of buyers within ${dist} km` }))
          const found = await lib.searchNearby({ lat: point.lat, lon: point.lon, km: dist, sel, max: 2000, asType: 'Business', signal,
            onStatus: (msg) => setLive((l) => ({ ...l, step: msg })),
            onPartial: (part, done, total) => setLive((l) => ({ ...l, items: merge(gList, classify(part)), step: `${done} of ${total} free map searches done within ${dist} km, still searching` })) })
          items = merge(gList, fresh(classify(found))).slice(0, 300)
        } else {
          if (useYP && !ypItems) ypItems = await ypRound()
          const ypList = ypItems || []
          items = await lib.searchNearby({ lat: point.lat, lon: point.lon, km: dist, sel: q.sel, cuisine: q.cuisine, max: 600, signal,
            onStatus: (msg) => setLive((l) => ({ ...l, step: msg })),
            onPartial: (part) => setLive((l) => ({ ...l, items: merge(ypList, part), step: `${part.length + ypList.length} found so far, still searching` })) })
          items = merge(ypList, items)
        }
        return q.targets ? items : fresh(items)
      }

      // Bring the number of leads chosen (5 to 25): if fewer are found, widen the distance automatically up to 100 km
      let items = await searchAt(dist)
      let usedKm = dist
      // bigger jumps so a quiet niche does not take 12 rounds
      for (const km of (abroad ? [10, 20, 35, 55, 75, 100, 150] : [10, 20, 35, 55, 75, 100]).filter((k) => k > dist)) {
        if (enough(items) || signal.aborted) break
        setLive((l) => ({ ...l, status: 'loading', step: `Only ${items.length} found within ${usedKm} km, widening to ${km} km` }))
        const more = await searchAt(km)
        usedKm = km
        if (more.length >= items.length) items = more
      }
      let totalFound = items.length
      let bigSkipped = 0 // medium and large companies left out of a portfolio search
      const remember = [] // businesses checked for email but not kept: remembered too, so they are not checked again

      const lookUp = async (b) => {
        try {
          const r = await lib.findEmailFor({ ...b, country: cc }, signal, isDemo ? null : attachment?.kind || null)
          // an email already used before (resume or portfolio) counts as not found, so a new business is picked
          if (r?.email && usedEmail(r.email)) { b.repeat = true }
          else if (r?.email) { b.email = r.email; b.emailFrom = r.from || null; b.emailHow = r.how || null; b.contact = r.contact || null }
          if (r?.website && !b.website) b.website = r.website
        } catch (e) { if (/Daily limit/.test(String(e?.message))) setRadiusNote(e.message) }
        b.checked = true
      }

      if (q.targets && !isDemo) {
        // EMAIL REQUIRED: per buyer type, check up to 6 businesses (best first) and keep the first 2 with a proper email.
        // If a type runs out, widen the distance and check new businesses.
        const MAX_CHECKS = PER + 4 // a few spare tries per audience for businesses without a proper email
        // with a resume / portfolio, emails from listings are checked again for the right person
        // portfolio emails go only to micro and small companies (they usually have no IT department)
        const sized = items.map((b) => ({ ...b, size: estimateSize(b, items) }))
        const forPortfolio = attachment?.kind === 'portfolio'
        bigSkipped += forPortfolio ? sized.filter((b) => !PORTFOLIO_SIZES.includes(b.size.size)).length : 0
        const pool = sized.filter((b) => !forPortfolio || PORTFOLIO_SIZES.includes(b.size.size))
          .map((b) => (attachment?.kind ? { ...b, email: null } : b))
        const checks = {}
        const kept = () => q.targets.map((t) => pool.filter((b) => b.target === t.label && b.email).slice(0, PER))
        const keptCount = () => kept().flat().length
        const show = () => setLive((l) => ({ ...l, status: 'loading', items: kept().flat(),
          step: `Finding proper emails: ${keptCount()} of ${MIN_LEADS} leads ready (${Object.values(checks).reduce((a, n) => a + n, 0)} businesses checked)` }))
        const round = async () => {
          const jobs = []
          for (const t of q.targets) {
            const have = pool.filter((b) => b.target === t.label && b.email).length
            const need = PER - have
            if (need <= 0) continue
            const left = MAX_CHECKS - (checks[t.label] || 0)
            const cand = lib.pickPerType(pool.filter((b) => b.target === t.label && !b.checked), 99).slice(0, Math.min(left, need + 1))
            for (const b of cand) { checks[t.label] = (checks[t.label] || 0) + 1; jobs.push(b) }
          }
          let next = 0
          const worker = async () => { while (next < jobs.length && !signal.aborted) { await lookUp(jobs[next++]); show() } }
          await Promise.all([worker(), worker(), worker()])
          return jobs.length
        }
        show()
        const radii = [10, 20, 35, 55, 75, 100].filter((k) => k > usedKm)
        while (!signal.aborted && keptCount() < MIN_LEADS) {
          const did = await round()
          if (keptCount() >= MIN_LEADS || signal.aborted) break
          if (did > 0) continue
          // every type has used its checks here or has no more businesses: widen once and try new ones
          const km = radii.shift()
          if (!km || Object.values(checks).every((n) => n >= MAX_CHECKS)) break
          setLive((l) => ({ ...l, step: `Not enough proper emails within ${usedKm} km, widening to ${km} km` }))
          const more = await searchAt(km)
          usedKm = km
          const seen = new Set(pool.map((b) => b.name.toLowerCase()))
          for (const b of more) {
            if (seen.has(b.name.toLowerCase())) continue
            const size = estimateSize(b, more)
            if (forPortfolio && !PORTFOLIO_SIZES.includes(size.size)) { bigSkipped++; continue }
            pool.push({ ...b, size, email: attachment?.kind ? null : b.email })
          }
          totalFound = pool.length
        }
        items = kept().flat()
        remember.push(...pool.filter((b) => b.checked))
      } else {
        if (attachment?.kind === 'portfolio' && !isDemo) {
          const all = items
          items = all.filter((b) => PORTFOLIO_SIZES.includes(estimateSize(b, all).size))
          bigSkipped += all.length - items.length
        }
        items = q.targets ? lib.pickPerType(items, PER) : items.slice(0, MIN_LEADS) // best matches first, as many as asked for
        // Other searches: look up emails for what was found, keep everything
        if (!signal.aborted && !isDemo && (attachment?.kind || items.some((b) => !b.email))) {
          const list = items.map((b) => ({ ...b }))
          const todo = list.filter((b) => attachment?.kind || !b.email)
          let next = 0, done = 0
          setLive((l) => ({ ...l, status: 'loading', items: list, step: `Finding emails (0 of ${todo.length})` }))
          const worker = async () => {
            while (next < todo.length && !signal.aborted) {
              await lookUp(todo[next++]); done++
              setLive((l) => ({ ...l, items: [...list], step: `Finding emails (${done} of ${todo.length}, ${list.filter((x) => x.email).length} found)` }))
            }
          }
          await Promise.all([worker(), worker(), worker()])
          items = list
        }
      }
      // businesses with no email are not shown at all (the agent only works by email)
      let noEmail = 0
      if (!isDemo) {
        const withMail = items.filter((b) => b.email)
        noEmail = items.length - withMail.length
        remember.push(...items.filter((b) => !b.email)) // remembered too, so they never come back in a later search
        items = withMail
      }
      const expanded = usedKm !== dist
      if (!isDemo && isAdmin && !signal.aborted) await markSeen({ clientId: client.id, items: [...items, ...remember].map((b) => ({ name: b.name, email: b.email })) })

      const stopped = signal.aborted
      const sizedItems = items.map((b) => ({ ...b, size: b.size || estimateSize(b, items) }))
      setLive({ status: 'done', items: sizedItems, bigSkipped, noEmail, where, fileKind: isDemo ? null : attachment?.kind || null, label: q.label, km: usedKm, near: point.label, stopped, runId, searchLabel, expandedFrom: expanded ? dist : null, wanted: MIN_LEADS, totalFound, startedAt, endedAt: Date.now() })
      await finish(`${stopped ? 'Stopped early. ' : ''}Found ${items.length} ${q.label} near ${point.label} (${usedKm} km${expanded ? `, widened from ${dist} km` : ''})`)
      return items.length
    } catch (e) {
      if (signal.aborted) {
        setLive((l) => ({ ...l, status: 'done', stopped: true, runId, searchLabel, endedAt: Date.now() }))
        await finish('Search stopped by you')
        return 0
      }
      setLive((l) => ({ ...l, status: 'error', items: [], reason: String(e?.message || '').slice(0, 160), endedAt: Date.now() }))
      await finish(`Search stopped: ${String(e?.message || 'the map service was busy').slice(0, 120)}`)
      return 0
    }
  }

  async function changeRadius(km) {
    setRadius(km)
    setRadiusNote('')
    if (!isDemo) {
      const res = await setSearchRadius({ clientId: client.id, km })
      setRadiusNote(res?.error || `Saved. The agent will search up to ${km} km in the next run.`)
      return
    }
    if (kind === 'leadgen' && demoStep >= 2 && live.status !== 'idle') runLiveSearch(place, km)
    if (demoStep < 2) {
      setRadiusNote(`The agent will search up to +${km} km when you press Start agent.`)
      return
    }
    const base = place?.area || 'Muscat'
    const steps = [
      `Expanding search to +${km} km around ${base}`,
      `Scanning ${RADIUS_TOWNS[km]}`,
      'Reading reviews of the new businesses',
      'Found 2 more businesses, adding them to your leads',
    ]
    for (let i = 0; i < steps.length; i++) {
      setAnim({ steps, i })
      await new Promise((r) => setTimeout(r, 1700))
    }
    const res = await demoExpand(km, client.id)
    setAnim(null)
    if (res?.error) setRadiusNote(res.error)
    router.refresh()
  }

  const outreachByLead = useMemo(() => {
    const map = {}
    for (const o of outreach) (map[o.lead_id] ||= []).push(o)
    return map
  }, [outreach])

  const followupsByLead = useMemo(() => {
    const map = {}
    for (const f of followups) (map[f.lead_id] ||= []).push(f)
    return map
  }, [followups])

  const leadById = useMemo(() => Object.fromEntries(leads.map((l) => [l.id, l])), [leads])

  const active = leads.filter((l) => l.status !== 'skipped')
  const stages = [
    { key: 'found', label: stageLabels[0], count: active.length },
    { key: 'contacted', label: stageLabels[1], count: leads.filter((l) => CONTACTED.includes(l.status)).length },
    { key: 'replied', label: stageLabels[2], count: leads.filter((l) => REPLIED.includes(l.status)).length },
    { key: 'meeting', label: stageLabels[3], count: leads.filter((l) => MEETING.includes(l.status)).length },
    { key: 'won', label: stageLabels[4], count: leads.filter((l) => l.status === 'won').length },
  ]
  const messagesSent = outreach.filter((o) => ['sent', 'replied', 'no_reply'].includes(o.status)).length
  const followupOpen = (f) => {
    const l = leadById[f.lead_id]
    return !f.done && f.due_date && (!l || (!l.do_not_contact && !CLOSED.includes(l.status)))
  }
  const dueFollowups = followups.filter((f) => followupOpen(f) && f.due_date <= today)
  const dueLeadIds = new Set(dueFollowups.map((f) => f.lead_id))
  const dncCount = leads.filter((l) => l.do_not_contact).length
  const dupCount = leads.filter((l) => l.duplicate_of).length
  const setup = mailboxProgress(mailbox)
  const drafts = outreach.filter((o) => o.status === 'draft')
  const approved = outreach.filter((o) => o.status === 'approved')
  // Approvals in two tabs: company emails (portfolio, offers) and resume emails (job applications)
  const [apTab, setApTab] = useState('company')
  const inTab = (o) => (apTab === 'resume') === isResumeMsg(o)
  const tabDrafts = isDemo ? drafts : drafts.filter(inTab)
  const tabApproved = isDemo ? approved : approved.filter(inTab)
  const apCounts = { company: drafts.filter((o) => !isResumeMsg(o)).length, resume: drafts.filter(isResumeMsg).length }
  const apSent = { company: approved.filter((o) => !isResumeMsg(o)).length, resume: approved.filter(isResumeMsg).length }

  const statusCounts = useMemo(() => {
    const c = {}
    for (const l of leads) c[l.status] = (c[l.status] || 0) + 1
    return c
  }, [leads])

  const visibleLeads = leads.filter((l) => {
    if (filter === 'dnc') { if (!l.do_not_contact) return false }
    else if (filter === 'dup') { if (!l.duplicate_of) return false }
    else if (filter === 'due') { if (!dueLeadIds.has(l.id)) return false }
    else if (filter !== 'all' && l.status !== filter) return false
    if (!query) return true
    const q = query.toLowerCase()
    return [l.business_name, l.area, l.category, l.ref_code].some((v) => v && v.toLowerCase().includes(q))
  })

  const lastContact = (leadId) => {
    const sent = (outreachByLead[leadId] || []).map((o) => o.sent_at).filter(Boolean).sort()
    return sent.length ? sent[sent.length - 1] : null
  }

  const openLead = openId ? leadById[openId] : null
  const viewStep = reviewStep ?? demoStep
  const focusOn = (id) => isDemo && !anim && DEMO[viewStep]?.target === id

  useEffect(() => { setReviewStep(null) }, [demoStep])

  function pickStep(n) {
    if (anim) return
    const next = n === demoStep || (demoStep === 7 && n === 7) ? null : n
    setReviewStep(next)
    const id = DEMO[n]?.target
    const el = id && document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const [tab, setTab] = useState('home')
  // the open page is kept in the address (#approve) and in this browser tab's memory,
  // so a refresh or a sign-in check never throws you back to Home
  useEffect(() => {
    let h = window.location.hash.slice(1)
    if (!APP_TABS.some((t) => t.key === h)) { try { h = sessionStorage.getItem('kst-tab') || '' } catch { h = '' } }
    if (APP_TABS.some((t) => t.key === h)) setTab(h)
  }, [])
  function goTab(k) {
    setTab(k)
    try { window.history.replaceState(null, '', `#${k}`) } catch {}
    try { sessionStorage.setItem('kst-tab', k) } catch {}
    window.scrollTo(0, 0)
  }

  const ownMail = useMailReady(Boolean(owner))

  // ---------- building blocks, shared by the demo page and the tabbed app ----------
  const companyPicker = isAdmin && !owner ? (
    <label className="client-switch">
      <span className="sr-only">Viewing company</span>
      <select defaultValue={client.slug} onChange={(e) => {
        // full page load: works on phones, where the in-app switch could snap back to the old company
        const slug = e.target.value
        if (slug && slug !== client.slug) window.location.assign(`/dashboard?client=${encodeURIComponent(slug)}`)
      }}>
        {[...clients.filter((c) => !c.is_demo), ...clients.filter((c) => c.is_demo)
          .sort((x, y) => SERVICE_KEYS.indexOf(x.demo_kind) - SERVICE_KEYS.indexOf(y.demo_kind))].map((c) => (
          <option key={c.id} value={c.slug}>{companyLabel(c)}</option>
        ))}
      </select>
    </label>
  ) : demoClients.length > 1 ? (
    <DemoSwitch clients={demoClients} current={client.slug} />
  ) : (
    <span className="client-name">{client.name}</span>
  )

  const reportData = { client, leads, outreach, followups, events, sentTotal, month: monthNumber(firstSentAt), today }

  const serviceTabs = !isDemo && services.length > 1 && (
    <ServiceTabs services={services} current={service} counts={serviceCounts}
      onPick={(s) => { setService(s); setFilter('all'); setOpenId(null) }} />
  )

  const agentBar = (
    <AgentBar
      client={client}
      leadsWanted={leadsWanted}
      onLeadsWanted={isDemo ? null : setLeadsWanted}
      service={isDemo ? kind : service}
      isAdmin={isAdmin}
      running={running}
      step={anim ? anim.steps[anim.i] : latestRun?.current_step}
      progress={anim ? (anim.i + 1) / anim.steps.length : null}
      latestRun={latestRun}
      place={isDemo ? place : null}
      radius={radius}
      radiusNote={radiusNote}
      onRadius={changeRadius}
      showRadius={!isDemo || kind === 'leadgen'}
      isDemo={isDemo}
      canSearch={(isAdmin && !isDemo) || (isDemo && kind === 'leadgen' && demoStep >= 2)}
      searching={live.status === 'loading'}
      onStop={() => searchCtrl.current?.abort()}
      onSearch={(text) => { lastSearch.current = text; return runLiveSearch(place, radius, text) }}
      calm={!isDemo}
      focus={focusOn('sec-agent')}
      attachment={attachment}
      onAttachment={setAttachment}
      files={files}
      fileKind={fileKind}
      onFileKind={setFileKind}
      country={isDemo ? DEFAULT_COUNTRY : country}
      onCountry={isDemo ? null : setCountry}
    />
  )

  const liveResults = ((isDemo && kind === 'leadgen' && show(2)) || (!isDemo && isAdmin)) && live.status !== 'idle' && (
    <LiveResults live={live} isDemo={isDemo} service={service} clientId={client.id} attachment={isDemo ? null : attachment} country={isDemo ? DEFAULT_COUNTRY : (live.country || country)}
      onRetry={() => runLiveSearch(place, radius, lastSearch.current)}
      onStop={() => searchCtrl.current?.abort()}
      clientName={client.name}
      onClear={() => setLive({ status: 'idle', items: [], where: '' })}
      onSaved={() => router.refresh()} />
  )

  const setupBanner = owner ? <MyEmail compact mail={ownMail} onChanged={reloadMail} /> : !isDemo && !setup.complete && (
    <button type="button" className="setup-banner" role="status" onClick={() => goTab('settings')}>
      <span className="setup-banner-dot" aria-hidden="true" />
      <span>
        <strong>Email setup {setup.done} of {setup.total} done.</strong>{' '}
        Until it is finished, emails may land in spam. {isAdmin ? 'Open Settings to finish the checklist.' : 'KS Tech is completing it with you.'}
      </span>
    </button>
  )

  const summary = show(2) && (
    <SummaryBar
      outreach={outreach}
      leads={leads}
      dueCount={dueFollowups.length}
      draftCount={drafts.length}
      approvedCount={approved.length}
      today={today}
      labels={stageLabels}
    />
  )

  const approvalsPanel = (
    <Approvals
      drafts={tabDrafts}
      approved={tabApproved}
      tab={isDemo ? null : apTab}
      onTab={setApTab}
      tabCounts={apCounts}
      tabApproved={apSent}
      leadById={leadById}
      isAdmin={isAdmin}
      onOpen={setOpenId}
      onApproveAll={() => setEmailFor('all')}
      onRejectAll={() => setEmailFor('rejectAll')}
      isDemo={isDemo}
      focus={focusOn('sec-approvals')}
      clientId={client.id}
      files={isDemo ? {} : files}
      onRewritten={() => router.refresh()}
    />
  )

  const pipeline = show(2) && (
    <section id="sec-pipeline" className={focusOn('sec-pipeline') ? 'pipeline focus' : 'pipeline'} aria-label="Lead pipeline">
      <div className="pipeline-head">
        <div className="title-block">
          <h1>{client.name}</h1>
          {client.description && <p className="client-desc">{client.description}</p>}
        </div>
        <div className="pipeline-meta">
          <p className="muted">
            {messagesSent} messages sent
            {dueFollowups.length > 0 && <> and {dueFollowups.length} follow-up{dueFollowups.length === 1 ? '' : 's'} due</>}
          </p>
          {isDemo
            ? <ReportButton data={reportData} />
            : <button type="button" className="btn btn-quiet" onClick={() => goTab('reports')}>Open reports</button>}
        </div>
      </div>
      <ol className="stages">
        {stages.map((s, i) => {
          const prev = i === 0 ? null : stages[i - 1].count
          return (
            <li key={s.key} className="stage">
              <span className="stage-count">{isDemo ? <AnimatedNumber value={s.count} /> : s.count}</span>
              <span className="stage-label">{s.label}</span>
              <span className="stage-track" aria-hidden="true">
                <span className="stage-fill" style={{ width: `${Math.max(pct(s.count, stages[0].count), s.count ? 4 : 0)}%` }} />
              </span>
              {prev !== null && <span className="stage-rate">{pct(s.count, prev)}% of previous step</span>}
            </li>
          )
        })}
      </ol>
    </section>
  )

  const activityPanel = (
    <section id="sec-activity" className={focusOn('sec-activity') ? 'panel focus' : 'panel'} aria-label="Agent activity">
      <h2>Agent activity</h2>
      {events.length === 0 ? (
        <p className="empty">The agent's work appears here: searches, drafts, approvals and replies.</p>
      ) : (
        <ul className="timeline">
          {events.map((e) => (
            <li key={e.id} className={`tl tl-${e.kind}`}>
              <span className="tl-dot" aria-hidden="true" />
              <span className="tl-msg">{e.message}</span>
              <span className="tl-time">{timeAgo(e.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )

  const mailboxPanel = owner ? null : <MailboxPanel key={`mb-${client.id}`} clientId={client.id} mailbox={mailbox} isAdmin={isAdmin} isDemo={isDemo} />

  const followupsPanel = show(5) && (
    <section className="panel" aria-label="Follow-ups due">
      <h2>Follow-ups due</h2>
      {isAdmin && !isDemo && <ReplyChecker clientId={client.id} />}
      {dueFollowups.length === 0 ? (
        <p className="empty">Nothing due today. If a business has not really replied, its follow-up appears here on the same weekday plus one of the next week (sent Wednesday, follow-up next Thursday). Auto-replies like "we will get back to you" do not count.</p>
      ) : (
        <ul className="fu-list">
          {dueFollowups.map((f) => {
            const lead = leadById[f.lead_id]
            const overdue = f.due_date < today
            return (
              <li key={f.id} className="fu-row">
                <button className="fu-item" onClick={() => setOpenId(f.lead_id)}>
                  <span className="fu-name">{lead?.business_name || 'Lead'}</span>
                  <span className={overdue ? 'fu-date overdue' : 'fu-date'}>
                    {overdue ? `Overdue since ${fmtDate(f.due_date)}` : 'Due today'}
                  </span>
                </button>
                {!isDemo && isAdmin && <SendFollowupButton f={f} />}
                {!isDemo && <FollowupDone id={f.id} />}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )

  const leadsPanel = (
    <section id="sec-leads" className={focusOn('sec-leads') ? 'panel leads focus' : 'panel leads'} aria-label="Leads">
      <div className="leads-head">
        <h2>Leads <span className="count">{visibleLeads.length}</span></h2>
        <div className="leads-tools">
          {isAdmin && !isDemo && !adding && (
            <button className="btn btn-brass" onClick={() => setAdding(true)}>+ Add lead</button>
          )}
          {isAdmin && !isDemo && allLeads.length > 0 && (
            <ClearLeads clientId={client.id} service={service} count={leads.length} label={DEMO_TYPE_LABEL[service]} />
          )}
          <input type="search" placeholder="Search name, area, category" value={query}
            onChange={(e) => setQuery(e.target.value)} aria-label="Search leads" />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status">
            <option value="all">All statuses ({leads.length})</option>
            {STATUS_ORDER.filter((s) => statusCounts[s]).map((s) => (
              <option key={s} value={s}>{STATUS[s]} ({statusCounts[s]})</option>
            ))}
            {dueLeadIds.size > 0 && <option value="due">Follow-up due ({dueLeadIds.size})</option>}
            {dupCount > 0 && <option value="dup">Possible duplicates ({dupCount})</option>}
            {dncCount > 0 && <option value="dnc">Do not contact ({dncCount})</option>}
          </select>
        </div>
      </div>

      {adding && (
        <AddLeadForm clientId={client.id} service={service} onOpenLead={setOpenId}
          onDone={(id) => { setAdding(false); if (id) setOpenId(id) }} />
      )}

      {visibleLeads.length === 0 ? (
        <p className="empty">
          {leads.length === 0
            ? (isDemo ? 'No leads yet. Your first researched businesses will appear here.' : 'No leads yet. Go to Find customers to run a search.')
            : 'No leads match this search. Clear the search or pick another status.'}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Business</th>
                <th scope="col">Why it fits</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">Score</th>
                <th scope="col">Last contact</th>
              </tr>
            </thead>
            <tbody>
              {visibleLeads.map((l) => (
                <tr key={l.id} onClick={() => setOpenId(l.id)} tabIndex={0}
                  className={l.do_not_contact ? 'row-dnc' : undefined}
                  onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(l.id) }}>
                  <td>
                    <span className="biz">{l.business_name}</span>
                    <span className="sub">{l.area}{l.category ? `, ${l.category.replace(/_/g, ' ')}` : ''}</span>
                    <LeadTags lead={l} dueToday={dueLeadIds.has(l.id)} dupOf={l.duplicate_of ? leadById[l.duplicate_of] : null} isAdmin={isAdmin} />
                    <WhyLead lead={l} />
                  </td>
                  <td>{l.problem_found || <span className="sub">General fit</span>}</td>
                  <td><span className={`pill pill-${l.status}`}>{STATUS[l.status] || l.status}</span></td>
                  <td className="num">{l.score ?? ''}</td>
                  <td>{fmtDate(lastContact(l.id)) || <span className="sub">Not yet</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )

  const overlays = (
    <>
      {openLead && (
        <LeadPanel
          key={openLead.id}
          lead={openLead}
          isAdmin={isAdmin}
          outreach={outreachByLead[openLead.id] || []}
          followups={followupsByLead[openLead.id] || []}
          dupOf={openLead.duplicate_of ? leadById[openLead.duplicate_of] : null}
          onOpenLead={setOpenId}
          visits={visitCounts[openLead.ref_code] || 0}
          showVisits={isAdmin && client.slug === 'kstech'}
          isDemo={isDemo}
          onEmail={() => setEmailFor(openLead.id)}
          onClose={() => setOpenId(null)}
        />
      )}

      {emailFor && (
        <EmailScreen
          mode={emailFor === 'all' || emailFor === 'rejectAll' ? emailFor : 'single'}
          lead={emailFor === 'all' ? null : leadById[emailFor]}
          leadOutreach={emailFor === 'all' ? [] : outreachByLead[emailFor] || []}
          drafts={emailFor === 'all' || emailFor === 'rejectAll' ? tabDrafts : drafts}
          leadById={leadById}
          isDemo={isDemo}
          demoStep={demoStep}
          clientId={client.id}
          kind={kind}
          onClose={() => setEmailFor(null)}
          onRefresh={() => router.refresh()}
        />
      )}
    </>
  )

  // ---------- demo: one guided page, same order as before ----------
  if (isDemo) {
    return (
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">KS</span>
            <span className="brand-name">KS Tech Leads</span>
          </div>
          <div className="topbar-right">
            {companyPicker}
            <ThemeToggle />
            <form action="/auth/signout" method="post">
              <button className="btn btn-ghost" type="submit" title={userEmail}>Sign out</button>
            </form>
          </div>
          <SentCounter key={`c-${client.id}`} total={sentTotal} firstSentAt={firstSentAt} />
          <StatusBadge key={client.id} isDemo={isDemo} />
        </header>

        <main className="content">
          <DemoGuide
            config={DEMO}
            typeLabel={DEMO_TYPE_LABEL[kind]}
            step={demoStep}
            viewStep={viewStep}
            onPick={pickStep}
            busy={Boolean(anim)}
            onNext={runDemoStep}
            error={demoError}
            draftsLeft={drafts.length}
          />
          {agentBar}
          {demoStep === 7 && !anim && <DemoPrices kind={kind} />}
          {viewStep === 1 && <DemoProfile kind={kind} name={client.name} description={client.description} place={place} radius={radius} />}
          {liveResults}
          {summary}
          {show(3) && approvalsPanel}
          {pipeline}
          {show(2) && (
            <div className="grid">
              <div className="side">
                {activityPanel}
                {isAdmin && !isDemo && <SearchCredits />}
              {isAdmin && !isDemo && <Candidates client={client} />}
              {isAdmin && !isDemo && <EmailAccounts />}
              {mailboxPanel}
                {followupsPanel}
              </div>
              <div className="main-col">{leadsPanel}</div>
            </div>
          )}
        </main>
        {overlays}
      </div>
    )
  }

  // ---------- real companies: clear sections with their own menu ----------
  const searching = live.status === 'loading'
  const badgeFor = (key) => {
    if (key === 'approvals') return drafts.length || null
    if (key === 'home') return dueFollowups.length || null
    return null
  }
  // Find tab: "Find jobs" while the resume is picked, "Find customers" for the company profile
  const findJobs = !isDemo && fileKind === 'resume'
  const tabs = APP_TABS.map((t) => (t.key === 'find' && findJobs
    ? { ...t, label: 'Find jobs', hint: 'Upload your resume, pick company types and area, then start a search' } : t))
  const current = tabs.find((t) => t.key === tab) || tabs[0]

  const navItems = (cls) => tabs.map((t) => {
    const n = badgeFor(t.key)
    return (
      <button key={t.key} type="button" className={tab === t.key ? `${cls} on` : cls}
        aria-current={tab === t.key ? 'page' : undefined} onClick={() => goTab(t.key)}>
        <NavIcon name={t.key} />
        <span className="nav-label">{t.short && cls === 'tab-item' ? t.short : t.label}</span>
        {n ? <span className="nav-badge">{n}</span> : null}
        {t.key === 'find' && searching && tab !== 'find' && <span className="nav-live" aria-label="Search running" />}
      </button>
    )
  })

  return (
    <div className="app">
      <aside className="side-nav" aria-label="Main menu">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">KS</span>
          <span className="brand-name">KS Tech Leads</span>
        </div>
        <div className="side-company">
          <span className="side-caption">Company</span>
          {companyPicker}
        </div>
        <nav className="nav">{navItems('nav-item')}</nav>
        <div className="side-foot">
          <ThemeToggle labeled />
          <form action="/auth/signout" method="post">
            <button className="nav-item" type="submit" title={userEmail}>
              <NavIcon name="out" /><span className="nav-label">Sign out</span>
            </button>
          </form>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-top">
          <span className="brand-mark mobile-only" aria-hidden="true">KS</span>
          <div className="app-top-title">
            <div className="title-row">
              <h1 className="page-title">{current.label}</h1>
              <InstallApp />
            </div>
            <p className="sub desktop-only">{current.hint}</p>
          </div>
          <div className="app-top-right">
            <SentCounter key={`c-${client.id}`} total={sentTotal} firstSentAt={firstSentAt} />
            <StatusBadge key={client.id} isDemo={false} />
            <span className="mobile-only"><ThemeToggle /></span>
          </div>
        </header>

        <main className="content">
          <div className="mobile-only mobile-company mobile-company-row">
            {companyPicker}
            <form action="/auth/signout" method="post">
              <button className="btn btn-ghost btn-signout" type="submit" title={userEmail}>Sign out</button>
            </form>
          </div>
          {serviceTabs}

          {tab === 'home' && (
            <>
              {setupBanner}
              {summary}
              {pipeline}
              <div className="grid-2">
                {followupsPanel}
                {activityPanel}
              </div>
            </>
          )}

          {tab === 'find' && (
            <>
              {isAdmin ? agentBar : (
                <section className="panel"><p className="empty">KS Tech runs the searches for you. New leads appear under Leads and new messages under Approvals.</p></section>
              )}
              {liveResults}
            </>
          )}

          {tab === 'approvals' && approvalsPanel}

          {tab === 'leads' && !isDemo && <VisitLists leads={allLeads} outreach={allOutreach} clientName={client.name} onOpen={setOpenId} />}
          {tab === 'leads' && leadsPanel}

          {tab === 'reports' && (
            <ReportsPage reportData={reportData} live={live} clientName={client.name} leads={allLeads} outreach={allOutreach}
              onFind={() => goTab('find')} />
          )}

          {tab === 'settings' && (
            <div className="settings">
              <section className="panel">
                <h2>Appearance</h2>
                <p className="muted small">Choose light or dark. It is remembered on this device.</p>
                <div className="settings-row"><ThemeToggle labeled /></div>
              </section>
              {owner && <MyProfile owner={owner} niches={AUDIENCE_NAMES} />}
              {owner && <MyEmail mail={ownMail} onChanged={reloadMail} />}
              {isAdmin && !owner && !isDemo && <EmailAccounts />}
              {mailboxPanel}
              <section className="panel">
                <h2>Account</h2>
                <div className="settings-row">
                  {isAdmin && !owner && <AddCompany />}
                  {isAdmin && !owner && <Link href="/admin" className="btn btn-ghost">Users</Link>}
                  <Link href="/account" className="btn btn-ghost">Change password</Link>
                  <form action="/auth/signout" method="post">
                    <button className="btn btn-ghost" type="submit">Sign out</button>
                  </form>
                </div>
                <p className="sub">Signed in as {userEmail}</p>
              </section>
            </div>
          )}
        </main>
      </div>

      <nav className="tab-bar" aria-label="Main menu">{navItems('tab-item')}</nav>
      {overlays}
    </div>
  )
}

const APP_TABS = [
  { key: 'home', label: 'Overview', short: 'Home', hint: 'This month at a glance: pipeline, follow-ups and agent activity' },
  { key: 'find', label: 'Find customers', short: 'Find', hint: 'Choose a niche, area and distance, then start a search' },
  { key: 'approvals', label: 'Approvals', short: 'Approve', hint: 'Check messages before anything is sent' },
  { key: 'leads', label: 'Leads', hint: 'Every saved business, with status and last contact' },
  { key: 'reports', label: 'Reports', hint: 'All PDF reports in one place' },
  { key: 'settings', label: 'Settings', short: 'Settings', hint: 'Email setup, companies, users and appearance' },
]

function NavIcon({ name }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }
  const paths = {
    home: <><path {...p} d="M3 11l9-7 9 7" /><path {...p} d="M5 10v10h14V10" /></>,
    find: <><circle {...p} cx="11" cy="11" r="6.5" /><path {...p} d="M20 20l-4.2-4.2" /></>,
    approvals: <><path {...p} d="M4 5h16v14H4z" /><path {...p} d="M8 12l3 3 5-6" /></>,
    leads: <><path {...p} d="M8 6h12M8 12h12M8 18h12" /><circle cx="4" cy="6" r="1.3" fill="currentColor" /><circle cx="4" cy="12" r="1.3" fill="currentColor" /><circle cx="4" cy="18" r="1.3" fill="currentColor" /></>,
    reports: <><path {...p} d="M6 3h9l4 4v14H6z" /><path {...p} d="M10 17v-4M13 17v-7M16 17v-2" /></>,
    settings: <><circle {...p} cx="12" cy="12" r="3" /><path {...p} d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
    out: <><path {...p} d="M15 4h4v16h-4" /><path {...p} d="M10 8l-4 4 4 4M6 12h10" /></>,
  }
  return <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>
}

// Reports tab: every PDF in one place
function ReportsPage({ reportData, live, clientName, leads, outreach, onFind }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function resultsPdf() {
    setBusy(true)
    setError('')
    try {
      const { downloadSearchResults } = await import('@/lib/searchReport')
      await downloadSearchResults({ live, clientName })
    } catch { setError('Could not create the PDF. Try again.') }
    setBusy(false)
  }
  const hasResults = live.items.length > 0 && live.status !== 'loading'
  return (
    <div className="reports">
      <GrandSearch leads={leads} outreach={outreach} clientName={clientName} />
      <div className="report-cards">
        <section className="panel report-card">
          <span className="report-kicker">Company report</span>
          <h2>{clientName}</h2>
          <p className="muted small">Pipeline, messages sent, replies, follow-ups and agent activity for this month.</p>
          <ReportButton data={reportData} />
        </section>
        <section className="panel report-card">
          <span className="report-kicker">Latest search results</span>
          <h2>{hasResults ? `${live.items.length} businesses` : 'No search yet'}</h2>
          <p className="muted small">
            {hasResults
              ? `${live.label || 'Businesses'} near ${live.where}, with phone, WhatsApp, email and website.`
              : 'Run a search to download its results with phone, WhatsApp, email and website.'}
          </p>
          {hasResults
            ? <button className="btn btn-quiet" disabled={busy} onClick={resultsPdf}>{busy ? 'Creating PDF...' : 'Download results (PDF)'}</button>
            : <button className="btn btn-quiet" onClick={onFind}>Go to Find customers</button>}
          {error && <p className="error">{error}</p>}
        </section>
      </div>
      <AllLeadsReport leads={leads} outreach={outreach} clientName={clientName} />
      <SearchReports leads={leads} outreach={outreach} clientName={clientName} showEmpty />
    </div>
  )
}


function LiveBadge() {
  const [online, setOnline] = useState(true)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return (
    <span className={online ? 'live' : 'live live-off'} role="status" aria-label={online ? 'System live' : 'Offline'}>
      <span className="live-dot" aria-hidden="true" />
      {online ? 'Live' : 'Offline'}
    </span>
  )
}

// One-line answer to "is this working?", shown first
function SummaryBar({ outreach, leads, dueCount, draftCount, approvedCount, today, labels }) {
  const monthStart = new Date(today.slice(0, 7) + '-01')
  const inMonth = (d) => d && new Date(d) >= monthStart
  const sent = outreach.filter((o) => inMonth(o.sent_at)).length
  const replies = outreach.filter((o) => inMonth(o.replied_at)).length
  const meetings = leads.filter((l) => MEETING.includes(l.status) && inMonth(l.updated_at)).length
  const monthName = new Date(today).toLocaleDateString('en-GB', { month: 'long' })
  const actions = []
  if (draftCount) actions.push(`${draftCount} waiting for your approval`)
  if (approvedCount) actions.push(`${approvedCount} approved, not sent yet`)
  if (dueCount) actions.push(`${dueCount} follow-up${dueCount === 1 ? '' : 's'} due`)

  return (
    <section className="summary" aria-label="This month">
      <p className="summary-line">
        <span className="summary-month">{monthName}:</span>{' '}
        <strong>{sent}</strong> {sent === 1 ? 'message' : 'messages'} sent, <strong>{replies}</strong> {replies === 1 ? 'reply' : 'replies'},{' '}
        <strong>{meetings}</strong> {labels[3].toLowerCase()}
      </p>
      {actions.length > 0 ? (
        <p className="summary-action">
          <span className="summary-dot" aria-hidden="true" />
          Needs your action: {actions.join(', ')}
        </p>
      ) : (
        <p className="summary-ok">Nothing needs your action right now.</p>
      )}
    </section>
  )
}

// Light / dark switch, remembered on this device
function ThemeToggle({ labeled = false }) {
  const [theme, setTheme] = useState('light')
  useEffect(() => {
    try { setTheme(localStorage.getItem('ks-theme') || 'light') } catch {}
  }, [])
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.setAttribute('data-theme', next)
    try { localStorage.setItem('ks-theme', next) } catch {}
  }
  const sun = <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  const moon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  if (labeled) {
    return (
      <button type="button" className="mode-switch" onClick={toggle} aria-label={label} aria-pressed={theme === 'dark'}>
        <span className={theme === 'light' ? 'mode-opt on' : 'mode-opt'}>{sun} Light</span>
        <span className={theme === 'dark' ? 'mode-opt on' : 'mode-opt'}>{moon} Dark</span>
      </button>
    )
  }
  return (
    <button type="button" className="btn btn-ghost theme-btn" onClick={toggle} aria-label={label}>
      {theme === 'dark' ? sun : moon}
    </button>
  )
}

// Admin: add another company (a client) and open its dashboard
function AddCompany() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [niche, setNiche] = useState('')
  const [area, setArea] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  if (!open) return <button className="btn btn-ghost" onClick={() => setOpen(true)}>+ Company</button>
  return (
    <div className="overlay overlay-top" onClick={() => !pending && setOpen(false)}>
      <form className="mail add-company" role="dialog" aria-modal="true" aria-label="Add a company" onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          setError('')
          startTransition(async () => {
            const res = await addCompany({ name, niche, area })
            if (res?.error) { setError(res.error); return }
            setOpen(false); setName(''); setNiche(''); setArea('')
            router.push(`/dashboard?client=${res.slug}`)
          })
        }}>
        <div className="mail-head"><h2>Add a company</h2>
          <button type="button" className="btn btn-plain" onClick={() => setOpen(false)} disabled={pending}>Close</button></div>
        <div className="mail-body">
          <label className="field"><span>Company name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Al Noor Travels" required /></label>
          <label className="field"><span>Their niche (what they sell)</span>
            <select value={niche} onChange={(e) => setNiche(e.target.value)}>
              <option value="">Choose...</option>
              {AUDIENCE_NAMES.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
            </select></label>
          <label className="field"><span>Area</span>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Ruwi, Muscat" /></label>
          <p className="sub">The search finds this company's customers, and drafts go out in this company's name.</p>
          {error && <p className="error">{error}</p>}
          <div className="mail-actions">
            <button className="btn btn-brass" type="submit" disabled={pending || !name.trim()}>{pending ? 'Adding...' : 'Add company'}</button>
          </div>
        </div>
      </form>
    </div>
  )
}

// Demo login: switch between the three demo companies
function DemoSwitch({ clients, current }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <label className="client-switch">
      <span className="sr-only">Demo type</span>
      <select value={current} disabled={pending}
        onChange={(e) => {
          const slug = e.target.value
          startTransition(async () => { await switchDemo(slug); router.refresh() })
        }}>
        {clients.map((c) => (
          <option key={c.id} value={c.slug}>{DEMO_TYPE_LABEL[c.demo_kind] || c.name}: {c.name.replace(' (Demo)', '')}</option>
        ))}
      </select>
    </label>
  )
}

// Month colours for the sent counter. Month 1 uses the default look,
// month 2 is blue, 3 brown, 4 green, then the list continues and loops after the last one.
const MONTH_COLORS = [
  null,          // month 1: default
  '#2563eb',     // 2 blue
  '#8b5a2b',     // 3 brown
  '#16a34a',     // 4 green
  '#7c3aed',     // 5 purple
  '#ea580c',     // 6 orange
  '#db2777',     // 7 pink
  '#0891b2',     // 8 cyan
  '#b91c1c',     // 9 red
  '#4d7c0f',     // 10 olive
  '#1e3a8a',     // 11 navy
  '#c026d3',     // 12 magenta
  '#b45309',     // 13 amber
  '#4338ca',     // 14 indigo
  '#e11d48',     // 15 rose
  '#047857',     // 16 emerald
  '#7f1d1d',     // 17 maroon
  '#0369a1',     // 18 ocean
  '#6b21a8',     // 19 plum
  '#a16207',     // 20 mustard
  '#be123c',     // 21 crimson
  '#0f766e',     // 22 teal
  '#9a3412',     // 23 copper
  '#475569',     // 24 slate
]

function monthNumber(firstSentAt) {
  if (!firstSentAt) return 1
  const start = new Date(firstSentAt)
  const now = new Date()
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth())
  if (now.getDate() < start.getDate()) months -= 1
  return Math.max(1, months + 1)
}

// Running total of emails sent for this company. Counts every email ever sent, never resets.
function SentCounter({ total, firstSentAt }) {
  const [shown, setShown] = useState(total)
  const [bump, setBump] = useState(false)
  const month = monthNumber(firstSentAt)
  const color = MONTH_COLORS[(month - 1) % MONTH_COLORS.length]

  useEffect(() => {
    if (total === shown) return
    if (total < shown) { setShown(total); return }
    setBump(true)
    let n = shown
    const step = Math.max(1, Math.ceil((total - shown) / 20))
    const t = setInterval(() => {
      n = Math.min(total, n + step)
      setShown(n)
      if (n >= total) { clearInterval(t); setTimeout(() => setBump(false), 600) }
    }, 50)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total])

  return (
    <span
      className={`sent-counter${bump ? ' bump' : ''}${color ? ' tinted' : ''}`}
      style={color ? { '--month-color': color } : undefined}
      title={`Total emails sent since the start. Month ${month}.`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="sent-icon">
        <path d="M3 6h18v12H3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M3 7l9 6 9-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <span className="sent-num">{shown.toLocaleString('en-US')}</span>
      <span className="sent-label">emails sent</span>
      <span className="sent-month">M{month}</span>
    </span>
  )
}

function ReportButton({ data }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run() {
    setBusy(true)
    setError('')
    try {
      const { downloadReport } = await import('@/lib/report')
      await downloadReport(data)
    } catch {
      setError('Could not create the PDF. Try again.')
    }
    setBusy(false)
  }
  return (
    <span className="report-btn-wrap">
      <button className="btn btn-quiet" onClick={run} disabled={busy}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="btn-icon">
          <path d="M12 3v12m0 0l-5-5m5 5l5-5M4 19h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {busy ? 'Creating PDF...' : 'Download report (PDF)'}
      </button>
      {error && <span className="error">{error}</span>}
    </span>
  )
}

// Top-right status light.
// Demo: starts red "AI agent offline", switches to green "AI agent activated" after 3 seconds.
// Both demo and real: turns red when the device loses internet (cable out, data off, Wi-Fi without internet)
// and green again as soon as the connection is back.
function StatusBadge({ isDemo }) {
  const [phase, setPhase] = useState(isDemo ? 'booting' : 'live')
  const [online, setOnline] = useState(true)

  useEffect(() => {
    if (!isDemo) return
    const t = setTimeout(() => setPhase('live'), 3000)
    return () => clearTimeout(t)
  }, [isDemo])

  useEffect(() => {
    let alive = true

    // Real check: ask the server every 8 seconds. Catches "Wi-Fi connected but no internet" too.
    async function ping() {
      if (!navigator.onLine) { if (alive) setOnline(false); return }
      try {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 5000)
        await fetch(`/login?ping=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: ctrl.signal })
        clearTimeout(timer)
        if (alive) setOnline(true)
      } catch {
        if (alive) setOnline(false)
      }
    }

    const goOffline = () => setOnline(false)
    const goOnline = () => ping()
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    ping()
    const interval = setInterval(ping, 8000)
    return () => {
      alive = false
      clearInterval(interval)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  const on = online && phase === 'live'
  const label = isDemo
    ? (on ? 'AI agent activated' : 'AI agent offline')
    : (online ? 'Live' : 'Offline')

  return (
    <span className={on ? 'status status-on' : 'status status-off'} role="status" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      <span className="status-text">{label}</span>
    </span>
  )
}

function DemoGuide({ config: DEMO, typeLabel, step, viewStep, onPick, busy, onNext, error, draftsLeft }) {
  const reviewing = viewStep !== step
  const s = DEMO[viewStep]
  const current = Math.min(step, 6)
  return (
    <section className={reviewing ? 'guide guide-review' : 'guide'} aria-label="Demo guide">
      <ol className="guide-steps">
        {DEMO_STEPS.map((n) => {
          const reached = n <= step
          const cls = [
            n < step ? 'done' : '',
            n === current && step < 7 ? 'current' : '',
            n === viewStep ? 'viewing' : '',
          ].filter(Boolean).join(' ')
          return (
            <li key={n} className={cls}>
              <button
                type="button"
                className="guide-step-btn"
                onClick={() => onPick(n)}
                disabled={!reached || busy}
                aria-current={n === viewStep ? 'step' : undefined}
                title={reached ? `Show step ${n}: ${DEMO[n].label}` : 'Reach this step first'}
              >
                <span className="guide-num">{n}</span>
                <span className="guide-label">{DEMO[n].label}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="guide-body">
        <div>
          <p className="guide-kicker">
            {reviewing
              ? `Looking back at step ${viewStep} of 6`
              : `${typeLabel} demo, ${step < 7 ? `step ${step} of 6` : 'complete'}`}
          </p>
          <h2>{s.title}</h2>
          <p className="guide-text">{s.text}</p>
          {!reviewing && step === 3 && (
            <p className="guide-hint">
              {draftsLeft} message{draftsLeft === 1 ? '' : 's'} left to review below.
            </p>
          )}
          {error && <p className="error">{error}</p>}
        </div>
        {reviewing ? (
          <button className="btn btn-quiet btn-lg" onClick={() => onPick(step)}>
            Back to {step < 7 ? `step ${step}` : 'the end'}
          </button>
        ) : s.button && (
          <button className={step === 7 ? 'btn btn-plain' : 'btn btn-brass btn-lg'} onClick={onNext} disabled={busy}>
            {busy ? 'Working...' : s.button}
          </button>
        )}
      </div>
    </section>
  )
}

const PROFILE = {
  leadgen: [
    ['Services', 'AC maintenance, cleaning, pest control, kitchen exhaust cleaning'],
    ['Ideal customers', 'Clinics, offices, business centres, restaurants, gyms, training centres'],
    ['Sends from', 'sales@gulffacility.example'],
    ['Per week', 'Up to 30 new businesses, emails only after your approval'],
  ],
  quotes: [
    ['Services', 'Trucks and trailers, warehousing, equipment hire, manpower supply'],
    ['What the agent does', 'Tracks every quote request and follows up when a customer goes quiet'],
    ['Reads from', 'Enquiry email inbox, WhatsApp, your quote list'],
    ['Sends from', 'sales@muscatlogistics.example'],
    ['Per week', 'Every open quote checked, follow-ups only after your approval'],
  ],
  booking: [
    ['Treatments', 'Check-ups, cleaning, whitening, braces'],
    ['What the agent does', 'Answers appointment enquiries and offers free times'],
    ['Reads from', 'WhatsApp, Instagram, website form, missed calls'],
    ['Sends from', 'Clinic WhatsApp'],
    ['Per week', 'Every enquiry answered the same day, messages only after your approval'],
  ],
}

function DemoProfile({ kind, name, description, place, radius }) {
  const rows = PROFILE[kind] || PROFILE.leadgen
  return (
    <section className="panel profile" aria-label="Company profile">
      <h2>{name}</h2>
      {description && <p className="client-desc">{description}</p>}
      <dl className="facts">
        {rows.map(([k, v]) => (
          <div key={k} className="fact-row"><dt>{k}</dt><dd>{v}</dd></div>
        ))}
        {kind === 'leadgen' && (
          <div className="fact-row">
            <dt>Areas</dt>
            <dd>{place ? `Near you (${place.label}), then ` : 'Near your location, then '}Al Khuwair, Ghubrah, Qurum, Bousher, Ghala, Ruwi{radius ? `, up to +${radius} km` : ''}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}

// Live radar: rotating sweep, rings, and business "blips" that light up as the agent finds them.
const BLIPS = [
  [68, 30], [30, 38], [58, 66], [78, 55], [40, 22], [24, 62], [50, 44], [70, 78], [36, 80], [82, 36],
]

function Radar({ active, progress = null, size = 'md' }) {
  // how many blips to show: follows progress when known, otherwise cycles while active
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active || progress !== null) return
    const t = setInterval(() => setTick((n) => (n + 1) % (BLIPS.length + 3)), 700)
    return () => clearInterval(t)
  }, [active, progress])
  const shown = !active ? 0 : progress !== null ? Math.round(progress * BLIPS.length) : Math.min(tick, BLIPS.length)

  return (
    <div className={`radar radar-${size}${active ? ' radar-on' : ''}`} aria-hidden="true">
      <span className="radar-ring r1" />
      <span className="radar-ring r2" />
      <span className="radar-ring r3" />
      <span className="radar-cross" />
      <span className="radar-sweep" />
      {BLIPS.map(([x, y], i) => (
        <span key={i} className={i < shown ? 'blip blip-on' : 'blip'} style={{ left: `${x}%`, top: `${y}%` }} />
      ))}
      <span className="radar-core" />
    </div>
  )
}

// Types text out letter by letter, like a live feed
function Typewriter({ text }) {
  const [out, setOut] = useState('')
  useEffect(() => {
    if (!text) { setOut(''); return }
    let i = 0
    setOut('')
    const t = setInterval(() => {
      i += 1
      setOut(text.slice(0, i))
      if (i >= text.length) clearInterval(t)
    }, 18)
    return () => clearInterval(t)
  }, [text])
  return (
    <>
      {out}
      <span className="caret" aria-hidden="true" />
    </>
  )
}

// Counts up from the previous value when a number changes
function AnimatedNumber({ value }) {
  const [shown, setShown] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    const from = prev.current
    const to = value
    prev.current = value
    if (from === to) { setShown(to); return }
    const start = performance.now()
    const dur = 900
    let raf
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur)
      const eased = 1 - Math.pow(1 - p, 3)
      setShown(Math.round(from + (to - from) * eased))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{shown}</>
}

function AgentBar({ client, service, isAdmin, isDemo, canSearch, searching, onSearch, running, step, progress, latestRun, place, radius, radiusNote, onRadius, showRadius, calm, focus, leadsWanted, onLeadsWanted, onStop, attachment, onAttachment, files, fileKind, onFileKind, country = DEFAULT_COUNTRY, onCountry }) {
  const abroad = !!onCountry && country !== DEFAULT_COUNTRY
  const router = useRouter()
  const [locating, setLocating] = useState(false)
  const [locNote, setLocNote] = useState('')
  const [typing, setTyping] = useState(false)
  const [areaText, setAreaText] = useState('')

  async function useMyLocation() {
    setLocNote('')
    setLocating(true)
    const here = await detectArea()
    if (!here) {
      setLocating(false)
      setLocNote('Location not available. Allow location for this site in your browser, then try again.')
      return
    }
    const res = await setBaseArea({ clientId: client.id, area: here.label })
    setLocating(false)
    setLocNote(res?.error || `Nearby now means around ${here.label}.`)
    router.refresh()
  }
  const [text, setText] = useState('')
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  function search() {
    setError('')
    const t = text.trim()
    if (!t) { setError('Type what to find, e.g. find clinics near Al Khuwair +10 km'); return }
    startTransition(async () => { await onSearch(t) })
  }
  function finish() {
    setError('')
    startTransition(async () => {
      const res = await finishAgentRun({ runId: latestRun.id, clientId: client.id, summary: text })
      if (res?.error) setError(res.error)
      setText('')
    })
  }

  return (
    <section id="sec-agent" className={`agent${running ? ' agent-on' : ''}${focus ? ' focus' : ''}`} aria-live="polite">
      <Radar active={running} progress={progress} />
      <div className="agent-text">
        <p className="agent-state">
          <span className="agent-dot" aria-hidden="true" />
          {running ? 'AI agent is working' : 'AI agent is on standby'}
        </p>
        <p className="agent-step">
          {running
            ? (calm ? (step || 'Working on your leads') : <Typewriter text={step || 'Working on your leads'} />)
            : latestRun?.finished_at
              ? `Last run ${fmtDate(latestRun.finished_at)}: ${latestRun.summary || 'completed'}`
              : 'Ready to start'}
        </p>
        {/* outside Oman your location and area do not apply; the distance is measured from the country's main city */}
        {showRadius && <div className="agent-place-row">
          <span className="agent-place">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="pin">
              <path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z" fill="currentColor" />
              <circle cx="12" cy="10" r="2.6" fill="var(--bg)" />
            </svg>
            {abroad ? `${countryOf(country).city}, ${countryOf(country).name}` : place ? place.label : client.is_demo ? 'Your location' : client.base_area || 'Your service area'}
          </span>
          {!isDemo && (
            <button type="button" className="btn btn-plain loc-btn" onClick={useMyLocation} disabled={locating || running || abroad}>
              {locating ? 'Finding you...' : client.base_area ? 'Update location' : 'Use my location'}
            </button>
          )}
          {!isDemo && !typing && (
            <button type="button" className="btn btn-plain loc-btn" onClick={() => { setTyping(true); setAreaText('') }} disabled={running || abroad}>
              Type area
            </button>
          )}
          {!isDemo && typing && (
            <form className="area-form" onSubmit={async (e) => {
              e.preventDefault()
              const a = areaText.trim()
              if (!a) return
              setLocating(true)
              // check the map knows this place before saving it
              const lib = await import('@/lib/liveSearch')
              const pt = await lib.geocode(a).catch(() => null)
              if (!pt) { setLocating(false); setLocNote(`"${a}" was not found on the map. Check the spelling, e.g. Al Khuwair, Ruwi, Seeb.`); return }
              const res = await setBaseArea({ clientId: client.id, area: pt.label || a })
              setLocating(false)
              setTyping(false)
              setLocNote(res?.error || `Searches now start from ${pt.label || a}.`)
              router.refresh()
            }}>
              <input value={areaText} onChange={(e) => setAreaText(e.target.value)} placeholder="e.g. Ruwi, Seeb, Sohar" aria-label="Area to search from" autoFocus />
              <button type="submit" className="btn btn-brass" disabled={locating || !areaText.trim()}>Save</button>
              <button type="button" className="btn btn-plain" onClick={() => setTyping(false)}>Cancel</button>
            </form>
          )}
          <label className="radius">
            <span className="sr-only">Search distance</span>
            <select value={radius} onChange={(e) => onRadius(Number(e.target.value))} disabled={running && isDemo} title={abroad ? `Distance from ${countryOf(country).city}` : undefined}>
              {RADIUS_OPTIONS.map((km) => (
                <option key={km} value={km}>{km} km</option>
              ))}
            </select>
          </label>
          {onCountry && (
            <label className="radius">
              <span className="sr-only">Country to search in</span>
              <select value={country} onChange={(e) => onCountry(e.target.value)} disabled={searching} aria-label="Country to search in">
                {/* job search: only countries where an emailed CV gets read can be picked */}
                <optgroup label="Direct apply (companies read emailed CVs)">
                  {DIRECT_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </optgroup>
                <optgroup label={fileKind === 'resume' ? 'Portal only (emailed CVs get no reply)' : 'Portal countries'}>
                  {PORTAL_COUNTRIES.map((c) => <option key={c.code} value={c.code} disabled={fileKind === 'resume'}>{c.name}{fileKind === 'resume' ? ' (portal only)' : ''}</option>)}
                </optgroup>
              </select>
            </label>
          )}
          {onLeadsWanted && (
            <label className="radius">
              <span className="sr-only">Leads per search</span>
              <select value={leadsWanted} onChange={(e) => onLeadsWanted(Number(e.target.value))} disabled={searching}>
                {LEADS_OPTIONS.map((n) => <option key={n} value={n}>{n} leads</option>)}
              </select>
            </label>
          )}
        </div>}
        {onCountry && country !== DEFAULT_COUNTRY && <p className="radius-note">Searching in {countryOf(country).name}, starting in {countryOf(country).city}. The distance is measured from {countryOf(country).city}: pick 5, 10 km and so on to widen. To start from another city, type it in the search (e.g. near Jeddah).</p>}
        {showRadius && radiusNote && <p className="radius-note">{radiusNote}</p>}
        {locNote && <p className="radius-note">{locNote}</p>}
        {progress !== null && (
          <span className="agent-progress" aria-hidden="true">
            <span style={{ width: `${progress * 100}%` }} />
          </span>
        )}
      </div>

      {canSearch && (
        <div className="agent-actions">
          {isDemo && <form className="agent-admin" onSubmit={(e) => { e.preventDefault(); if (!pending && !searching) search() }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. find clinics near Al Khuwair +10 km"
              aria-label="What should the agent find?"
              enterKeyHint="search"
            />
            <button type="submit" className="btn btn-brass" disabled={pending || searching}>{searching ? 'Searching...' : 'Search'}</button>
            {error && <span className="error">{error}</span>}
          </form>}
          {isAdmin && !isDemo && running && !searching && (
            <button type="button" className="link-btn small" onClick={finish} disabled={pending}>Stop the old run</button>
          )}
        </div>
      )}

      {canSearch && isAdmin && !isDemo && (
        <PortfolioBox client={client} attachment={attachment} onChange={onAttachment} disabled={pending || searching}
          files={files} kind={fileKind} onKind={onFileKind} country={country}
          area={country !== DEFAULT_COUNTRY ? countryOf(country).city : (client.base_area || 'Al Khuwair').split(',')[0]} km={radius || 5} searching={searching} onStop={onStop}
          onPick={(q) => { setText(q); setError(''); startTransition(async () => { await onSearch(q) }) }} />
      )}
      {canSearch && isAdmin && !isDemo && (
        <SearchHelp
          area={(client.base_area || 'Al Khuwair').split(',')[0]}
          km={radius || 5}
          disabled={pending || searching}
          audiences={AUDIENCE_NAMES}
          clientId={client.id}
          niche={client.niche}
          searching={searching}
          onStop={onStop}
          onPick={(q) => { setText(q); setError(''); startTransition(async () => { await onSearch(q) }) }}
        />
      )}
    </section>
  )
}


// Which country a search was in: from its label ("UAE: ..."), else the lead's phone code, else Oman
// Which country a search was in: from its label ("UAE: ..."), else place names / web domain, else phone code, else Oman
const PLACE_COUNTRY = [
  [/\b(dubai|abu dhabi|sharjah|ajman|ras al khaimah|fujairah|umm al quwain|al ain|jebel ali|uae|emirates)\b/i, 'AE'],
  [/\b(riyadh|jeddah|dammam|khobar|saudi|ksa|makkah|madinah)\b/i, 'SA'],
  [/\b(doha|qatar)\b/i, 'QA'], [/\b(manama|bahrain)\b/i, 'BH'], [/\b(kuwait)\b/i, 'KW'],
  [/\b(dublin|cork|galway|limerick|ireland)\b/i, 'IE'],
  [/\b(karachi|lahore|islamabad|rawalpindi|pakistan)\b/i, 'PK'],
]
const TLD_COUNTRY = { ae: 'AE', sa: 'SA', qa: 'QA', bh: 'BH', kw: 'KW', ie: 'IE', pk: 'PK', om: 'OM', uk: 'GB', ca: 'CA', au: 'AU', nz: 'NZ', de: 'DE', in: 'IN' }
function searchCountry(lead) {
  const label = String(lead?.search_label || '')
  const byLabel = COUNTRIES.find((c) => label.startsWith(`${c.name}:`))
  if (byLabel) return byLabel.name
  const text = `${lead?.business_name || ''} ${lead?.area || ''} ${label}`
  const place = PLACE_COUNTRY.find(([re]) => re.test(text))
  if (place) return countryOf(place[1]).name
  const host = `${lead?.website || ''} ${String(lead?.email || '').split('@')[1] || ''}`.toLowerCase()
  const tld = (host.match(/\.([a-z]{2})(?:\/|\s|$)/) || [])[1]
  if (tld && TLD_COUNTRY[tld]) return countryOf(TLD_COUNTRY[tld]).name
  const ph = String(lead?.phone || '').split(/[;,/|]| or /i)[0].replace(/[^\d+]/g, '')
  if (/^(\+|00)/.test(ph)) {
    const d = ph.replace(/^(\+|00)/, '')
    const hit = [...COUNTRIES].sort((a, b) => String(b.dial).length - String(a.dial).length).find((c) => c.dial && d.startsWith(String(c.dial)))
    if (hit) return hit.name
  }
  return countryOf(DEFAULT_COUNTRY).name
}
function fmtDateTime(value) {
  if (!value) return ''
  const d = new Date(value)
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}`
}
// Emails grouped by the search that found them, oldest search = Search 1, newest shown first.
// Older leads have no search id: they are grouped by country and by when they were saved
// (leads saved within 15 minutes of each other count as one search).
function groupBySearch(list, leadById) {
  const g = {}
  const loose = []
  for (const o of list) {
    const l = leadById[o.lead_id]
    const key = l?.search_run_id || l?.search_label
    if (!key) { loose.push(o); continue }
    const grp = (g[key] ||= { key, label: l.search_label || '', country: searchCountry(l), at: l.created_at || o.created_at, items: [] })
    grp.items.push(o)
    const t = l.created_at || o.created_at
    if (t && (!grp.at || t < grp.at)) grp.at = t
  }
  const timeOf = (o) => leadById[o.lead_id]?.created_at || o.created_at || ''
  const byCountry = {}
  for (const o of loose) {
    const l = leadById[o.lead_id]
    ;(byCountry[l ? searchCountry(l) : 'Unknown'] ||= []).push(o)
  }
  for (const [country, items] of Object.entries(byCountry)) {
    items.sort((a, b) => String(timeOf(a)).localeCompare(String(timeOf(b))))
    let cur = null, last = 0
    for (const o of items) {
      const t = Date.parse(timeOf(o)) || 0
      if (!cur || (t && last && t - last > 15 * 60000)) {
        cur = { key: `old-${country}-${t || items.indexOf(o)}`, label: '', country, at: timeOf(o) || null, items: [], old: true }
        g[cur.key] = cur
      }
      cur.items.push(o)
      if (t) last = t
    }
  }
  const out = Object.values(g).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
  out.forEach((x, i) => { x.num = i + 1; x.title = String(x.label).replace(/^[^:]{2,40}:\s*/, '') })
  return out.reverse()
}

// One collapsible box per search: country, date and time, count, and its own buttons
function SearchGroups({ groups, render, actions, defaultOpen = 0 }) {
  const [open, setOpen] = useState({})
  if (!groups.length) return null
  const isOpen = (gr, i) => open[gr.key] ?? (i < defaultOpen)
  const jump = (gr) => {
    setOpen((m) => ({ ...m, [gr.key]: true }))
    setTimeout(() => document.getElementById(`sg-${gr.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  return (
    <>
      {groups.length > 1 && (
        <div className="search-chips" aria-label="Searches">
          <span className="sub">{groups.length} searches. Tap one to open it and read its emails:</span>
          {groups.map((gr) => (
            <button key={gr.key} type="button" className="search-chip" onClick={() => jump(gr)}>
              Search {gr.num} · {gr.country} <span className="count">{onePerLead(gr.items).length}</span>
            </button>
          ))}
        </div>
      )}
      {groups.map((gr, i) => {
        const o = isOpen(gr, i)
        return (
          <div key={gr.key} id={`sg-${gr.key}`} className="search-group">
            <button type="button" className="search-group-head" aria-expanded={o} onClick={() => setOpen((m) => ({ ...m, [gr.key]: !o }))}>
              <span className="search-group-title">{o ? '▾' : '▸'} Search {gr.num}: {gr.country} <span className="count">{onePerLead(gr.items).length}</span></span>
              <span className="sub">{gr.at ? fmtDateTime(gr.at) : 'Date not known'}{gr.title ? ` · ${gr.title}` : gr.old ? ' · older search' : ''}</span>
            </button>
            {o && (<>{render(gr)}{actions?.(gr)}</>)}
          </div>
        )
      })}
    </>
  )
}

function Approvals({ drafts, approved, leadById, isAdmin, onOpen, onApproveAll, onRejectAll, isDemo, focus, clientId, files = {}, onRewritten, tab, onTab, tabCounts = {}, tabApproved = {} }) {
  // re-read connected Gmail accounts each time Approvals opens, so Send now shows right after connecting
  useEffect(() => { if (isAdmin && !isDemo) reloadMail() }, [isAdmin, isDemo])
  const [rwMsg, setRwMsg] = useState('')
  const [rwPending, startRw] = useTransition()
  // Send all: one email at a time, each shows Sending... then Sent (or the reason it failed)
  const router = useRouter()
  const [bulk, setBulk] = useState({})
  const [sendingAll, setSendingAll] = useState(false)
  const [bulkDone, setBulkDone] = useState(0)
  const [bulkTotal, setBulkTotal] = useState(0)
  const [bulkMsg, setBulkMsg] = useState('')
  const stopRef = useRef(false)
  const [nextIn, setNextIn] = useState(0)
  const [onBreak, setOnBreak] = useState(false)
  const sendable = approved.filter((o) => o.channel === 'email' && leadById[o.lead_id]?.email && !leadById[o.lead_id]?.do_not_contact)
  async function sendAll(only) {
    const list = Array.isArray(only) ? [...only] : [...sendable]
    // batches of 10: a few seconds between emails, then a break after each batch (1 min, 2 min, 3 min...)
    const BATCH = 10
    const batches = Math.ceil(list.length / BATCH)
    const breakMins = (batches - 1) * batches / 2
    const mins = Math.ceil(breakMins + (list.length * 7) / 60)
    if (!list.length || !window.confirm(`Send ${list.length} approved emails in batches of ${BATCH}, with a break after each batch (1 minute, then 2, then 3...)? About ${mins} minutes in total. Keep this page open with the screen on until it finishes.`)) return
    stopRef.current = false
    // keep the phone screen on while sending (where the browser allows it)
    let lock = null
    try { lock = await navigator.wakeLock?.request('screen') } catch { lock = null }
    setSendingAll(true); setBulkMsg(''); setBulkTotal(list.length); setBulkDone(0)
    let ok = 0, failed = 0
    for (let i = 0; i < list.length; i++) {
      if (stopRef.current) break
      const o = list[i]
      setBulkDone(i)
      setBulk((b) => ({ ...b, [o.id]: { state: 'sending' } }))
      let r
      try { r = await sendEmailNow({ id: o.id }) } catch (e) { r = { error: 'Network problem, try again.' } }
      if (r?.error) { failed++; setBulk((b) => ({ ...b, [o.id]: { state: 'error', msg: r.error } })) }
      else { ok++; setBulk((b) => ({ ...b, [o.id]: { state: 'sent' } })) }
      // 5 to 10 seconds between emails; after every 10, a longer break that grows: 1 min, 2 min, 3 min...
      if (i < list.length - 1 && !stopRef.current) {
        const endOfBatch = (i + 1) % BATCH === 0
        let left = endOfBatch ? 60 * ((i + 1) / BATCH) : 5 + Math.floor(Math.random() * 6)
        setOnBreak(endOfBatch)
        while (left > 0 && !stopRef.current) {
          setNextIn(left)
          await new Promise((res) => setTimeout(res, 1000))
          left--
        }
        setNextIn(0)
        setOnBreak(false)
      }
    }
    try { await lock?.release() } catch { /* ignore */ }
    setNextIn(0)
    setSendingAll(false)
    setBulkMsg(`${ok} sent${failed ? `, ${failed} not sent (reason shown on each)` : ''}${stopRef.current ? '. Stopped.' : '.'}`)
    router.refresh()
  }
  // one box per search, each can be opened, approved or rejected on its own
  const groups = useMemo(() => groupBySearch(drafts, leadById), [drafts, leadById])
  const approvedGroups = useMemo(() => groupBySearch(approved, leadById), [approved, leadById])
  const [groupBusy, setGroupBusy] = useState('')
  const [groupMsg, setGroupMsg] = useState('')
  async function actOnGroup(gr, action) {
    const list = action === 'approve' ? onePerLead(gr.items) : gr.items
    const what = `Search ${gr.num} (${gr.country}, ${fmtDateTime(gr.at)})`
    if (!window.confirm(`${action === 'approve' ? 'Approve' : 'Reject'} ${onePerLead(gr.items).length} emails from ${what}?`)) return
    setGroupBusy(gr.key); setGroupMsg('')
    let failed = 0
    for (const o of list) {
      let r
      try { r = await reviewOutreach({ id: o.id, action }) } catch { r = { error: 'network' } }
      if (r?.error && r.error !== 'This email was already reviewed.') failed++
    }
    setGroupBusy('')
    setGroupMsg(`${what}: ${list.length - failed} ${action === 'approve' ? 'approved' : 'rejected'}${failed ? `, ${failed} failed (try again)` : ''}.`)
    router.refresh()
  }
  // WhatsApp sales drafts written by mistake in a resume search: find each company's email and make it a resume email
  const waDrafts = drafts.filter((o) => o.channel === 'whatsapp' && !o.file_kind)
  const resumeReady = files.resume?.url && files.resume?.analysis && !files.resume.analysis.error
  const [rescue, setRescue] = useState({ busy: false, done: 0, total: 0, ok: 0, none: 0, msg: '' })
  async function rescueAll() {
    const list = [...waDrafts]
    if (!list.length || !window.confirm(`Find an email for each of these ${list.length} companies and turn their messages into resume cover letters with your resume attached? Nothing is sent: they come back here for your approval.`)) return
    let ok = 0, none = 0, done = 0
    setRescue({ busy: true, done: 0, total: list.length, ok: 0, none: 0, msg: '' })
    let next = 0
    const worker = async () => {
      while (next < list.length) {
        const o = list[next++]
        let r
        try { r = await rescueToResume({ id: o.id, attachment: { ...files.resume, kind: 'resume' } }) } catch { r = { none: true } }
        if (r?.ok) ok++; else none++
        done++
        setRescue((x) => ({ ...x, done, ok, none }))
      }
    }
    await Promise.all([worker(), worker(), worker()])
    setRescue({ busy: false, done, total: list.length, ok, none, msg: `${ok} turned into resume emails with your resume attached. ${none ? `${none} have no email anywhere, so they stay as WhatsApp (you can visit or call them).` : ''}` })
    router.refresh()
  }
  const fileEmails = [...drafts, ...approved].filter((o) => o.channel === 'email' && (o.file_kind || /\/portfolios\/|\[your name\]|Please find (my CV|our company profile)/.test(o.message_draft || '')))
  function rewrite() {
    setRwMsg('')
    startRw(async () => {
      // each kind of email is rewritten with its own file: resume emails with the resume, company emails with the profile
      let done = 0, wrong = 0, err = ''
      for (const k of ['resume', 'portfolio']) {
        const f = files[k]
        if (!f?.analysis || f.analysis.error) continue
        const r = await rewriteFileEmails({ clientId, attachment: { ...f, kind: k } })
        if (r?.error) err = r.error; else { done += r.done; wrong += r.wrong || 0 }
      }
      const r = err && !done ? { error: err } : { done, wrong }
      setRwMsg(r?.error || `${r.done} emails rewritten, each for its own company. Check and approve them below.${r.wrong ? ` ${r.wrong} have an email that looks like another company's (marked in red): fix or reject those.` : ''}`)
      if (!r?.error) onRewritten?.()
    })
  }

  return (
    <section id="sec-approvals" className={focus ? 'panel approvals focus' : 'panel approvals'} aria-label="Emails waiting for approval">
      {tab && (
        <div className="ap-tabs" role="tablist" aria-label="Kind of email">
          {[['company', 'Company emails'], ['resume', 'Resume emails']].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'ap-tab ap-tab-on' : 'ap-tab'} onClick={() => onTab(k)}>
              {l} <span className="count">{tabCounts[k] || 0}</span>
              {tabApproved[k] ? <span className="sub"> · {tabApproved[k]} ready to send</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className="panel-head">
        <h2>{tab === 'resume' ? 'Resume emails' : tab === 'company' ? 'Company emails' : 'Waiting for your approval'} <span className="count">{drafts.length}</span></h2>
        {onePerLead(drafts).length > 1 && (
          <span className="head-actions">
            <button className="btn btn-quiet" onClick={onApproveAll}>
              Approve all ({onePerLead(drafts).length})
            </button>
            <button className="btn btn-plain" onClick={onRejectAll}>
              Reject all ({onePerLead(drafts).length})
            </button>
          </span>
        )}
      </div>
      {isAdmin && !isDemo && waDrafts.length > 0 && (
        <div className="rewrite-box">
          {resumeReady ? (
            <button className="btn btn-quiet" disabled={rescue.busy} onClick={rescueAll}>
              {rescue.busy ? `Finding emails: ${rescue.done} of ${rescue.total} (${rescue.ok} done)` : `Turn ${waDrafts.length} WhatsApp messages into resume emails`}
            </button>
          ) : (
            <p className="sub">To turn the {waDrafts.length} WhatsApp messages into resume emails, pick your resume on Find jobs first.</p>
          )}
          {rescue.msg && <p className="ok" role="status">{rescue.msg}</p>}
        </div>
      )}
      {isAdmin && !isDemo && fileEmails.length > 0 && (
        <div className="rewrite-box">
          {['resume', 'portfolio'].some((k) => files[k]?.analysis && !files[k].analysis.error) ? (
            <button className="btn btn-quiet" disabled={rwPending} onClick={rewrite}>
              {rwPending ? 'Rewriting...' : `Rewrite ${fileEmails.length} resume / profile emails for each company`}
            </button>
          ) : (
            <p className="sub">To rewrite the {fileEmails.length} resume or profile emails for each company, first upload and analyze the file on Find customers.</p>
          )}
          {rwMsg && <p className={/rewritten/.test(rwMsg) ? 'ok' : 'error'} role="status">{rwMsg}</p>}
        </div>
      )}
      {approved.length > 0 && (
        <div className="ready-top">
          <h3 className="approved-head">
            {isDemo || isAdmin ? 'Approved, ready to send' : 'Approved, waiting for you to send'}
            <span className="count-badge">{approved.length}</span>
          </h3>
          {isAdmin && !isDemo && sendable.length > 0 && (
            <div className="send-all">
              <button type="button" className="btn btn-primary" disabled={sendingAll} onClick={() => sendAll()}>
                {sendingAll ? `Sending ${bulkDone + 1} of ${bulkTotal}...` : `Send all (${sendable.length})`}
              </button>
              {sendingAll && <button type="button" className="btn btn-plain" onClick={() => { stopRef.current = true }}>Stop</button>}
              {sendingAll && <p className="sub" role="status">{nextIn > 0 ? (onBreak ? `${bulkDone + 1} sent. Break: next batch in ${Math.floor(nextIn / 60)}:${String(nextIn % 60).padStart(2, '0')}.` : `${bulkDone + 1} sent. Next email in ${nextIn} seconds.`) : 'Sending...'} Keep this page open.</p>}
              {bulkMsg && <p className="sub" role="status">{bulkMsg}</p>}
            </div>
          )}
          <SearchGroups groups={approvedGroups}
            actions={(gr) => {
              const can = gr.items.filter((o) => sendable.includes(o))
              return isAdmin && !isDemo && can.length > 0 ? (
                <div className="search-group-actions">
                  <button type="button" className="btn btn-primary" disabled={sendingAll} onClick={() => sendAll(can)}>
                    {`Send this search (${can.length})`}
                  </button>
                </div>
              ) : null
            }}
            render={(gr) => (
              <ul className="approved-list">
                {gr.items.map((o) => <ApprovedRow key={o.id} o={o} lead={leadById[o.lead_id]} isAdmin={isAdmin} bulk={bulk[o.id]} />)}
              </ul>
            )} />
        </div>
      )}
      <p className="muted small">Nothing is sent until you approve it.{drafts.some((o) => o.language && o.language !== 'en') ? ' Where a message has two languages, approve the one you want; the other is cancelled.' : ''}</p>
      {drafts.length === 0 && approved.length === 0 ? (
        <p className="empty">No emails to review. When the agent writes new emails, they appear here before anything is sent.</p>
      ) : (
        <>
          {groupMsg && <p className="sub" role="status">{groupMsg}</p>}
          <SearchGroups groups={groups} defaultOpen={1}
            actions={(gr) => (
              <div className="search-group-actions">
                <button type="button" className="btn btn-quiet" disabled={Boolean(groupBusy)} onClick={() => actOnGroup(gr, 'approve')}>
                  {groupBusy === gr.key ? 'Working...' : `Approve this search (${onePerLead(gr.items).length})`}
                </button>
                <button type="button" className="btn btn-plain" disabled={Boolean(groupBusy)} onClick={() => actOnGroup(gr, 'reject')}>
                  Reject this search
                </button>
              </div>
            )}
            render={(gr) => (
              <ul className="drafts">
                {gr.items.map((o) => <DraftCard key={o.id} o={o} lead={leadById[o.lead_id]} onOpen={onOpen} />)}
              </ul>
            )} />
        </>
      )}
    </section>
  )
}

const SOURCE_LABEL = {
  google_maps: 'Google Maps listing and customer reviews',
  yellow_pages: 'Yellow Pages Oman listing',
  kudos_center_list: 'Official KUDOS/IC3 testing centre list',
}

function whyText(lead) {
  if (lead.why_chosen) return lead.why_chosen
  const parts = []
  if (lead.problem_found) parts.push(`We spotted a clear need: ${lead.problem_found.toLowerCase()}.`)
  if (lead.problem_evidence) parts.push(`Evidence: ${lead.problem_evidence}.`)
  if (lead.suggested_service) parts.push(`Your service fits it directly: ${lead.suggested_service.toLowerCase()}.`)
  if (!parts.length) parts.push('This business matches your ideal customer type and service area.')
  return parts.join(' ')
}

function WhyLead({ lead, compact = false }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  if (!lead) return null
  return (
    <>
      <button
        type="button"
        className={compact ? 'why-btn why-compact' : 'why-btn'}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}
        aria-label={`Why ${lead.business_name} was chosen`}
      >
        <span className="why-q" aria-hidden="true">?</span>
        Why this lead?
      </button>
      {open && (
        <div className="overlay overlay-top overlay-why" onClick={(e) => { e.stopPropagation(); setOpen(false) }}>
          <div className="why-box" role="dialog" aria-modal="true" aria-label="Why this lead" onClick={(e) => e.stopPropagation()}>
            <p className="why-kicker">Why this lead</p>
            <h2>{lead.business_name}</h2>
            <p className="why-text">{whyText(lead)}</p>
            <dl className="facts why-facts">
              {lead.problem_found && (<><dt>Opportunity</dt><dd>{lead.problem_found}</dd></>)}
              {lead.problem_evidence && (<><dt>Evidence</dt><dd>{lead.problem_evidence}</dd></>)}
              {lead.suggested_service && (<><dt>Our offer</dt><dd>{lead.suggested_service}</dd></>)}
              {lead.score != null && (
                <>
                  <dt>Match score</dt>
                  <dd>
                    <span className="why-score">{lead.score}</span> / 10
                    <span className="why-meter" aria-hidden="true"><span style={{ width: `${lead.score * 10}%` }} /></span>
                  </dd>
                </>
              )}
              {(lead.area || lead.category) && (<><dt>Business</dt><dd>{[lead.category?.replace(/_/g, ' '), lead.area].filter(Boolean).join(', ')}</dd></>)}
              {lead.source && (<><dt>Found via</dt><dd>{SOURCE_LABEL[lead.source] || lead.source.replace(/_/g, ' ')}</dd></>)}
            </dl>
            <button className="btn btn-primary" onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      )}
    </>
  )
}

function DraftCard({ o, lead, onOpen }) {
  const [editing, setEditing] = useState(false)
  const [subject, setSubject] = useState(o.subject || '')
  const [body, setBody] = useState(o.message_draft || '')
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function review(action) {
    setError('')
    startTransition(async () => {
      const res = await reviewOutreach({
        id: o.id,
        action,
        message: editing ? body : null,
        subject: editing ? subject : null,
      })
      if (res?.error) setError(res.error)
    })
  }

  return (
    <li className="draft">
      <div className="draft-head">
        <span className="draft-title">
          <button className="link-btn" onClick={() => onOpen(o.lead_id)}>{lead?.business_name || 'Lead'}</button>
          <WhyLead lead={lead} compact />
        </span>
        <span className="sub">
          {o.language && o.language !== 'en' && <span className="tag tag-lang">{LANG_LABEL[o.language] || o.language}</span>}{' '}
          {CHANNEL[o.channel] || o.channel}{lead?.email && o.channel === 'email' ? ` to ${lead.email}` : ''}
          {o.channel === 'email' && lead?.email && ['mismatch', 'fake'].includes(emailMatch(lead.email, lead.business_name, lead.website)) && (
            <span className="error"> This email looks like another company's, not {lead.business_name}'s. Fix it on the lead or reject.</span>
          )}
        </span>
      </div>

      {editing ? (
        <div className="edit">
          {o.attachment_name && <p className="draft-attach">📎 Attached: {o.attachment_name}</p>}
          {o.channel === 'email' && (
            <input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" placeholder="Subject" />
          )}
          <textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message" dir={RTL.includes(o.language) ? 'rtl' : undefined} />
        </div>
      ) : (
        <>
          {o.subject && <p className="draft-subject">{o.subject}</p>}
          {o.attachment_name && <p className="draft-attach">📎 Attached: {o.attachment_name}</p>}
          <p className={expanded ? 'draft-body' : 'draft-body clamp'} dir={RTL.includes(o.language) ? 'rtl' : undefined} lang={o.language || 'en'}>{o.message_draft}</p>
          <button className="link-btn small" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show less' : 'Read full message'}
          </button>
        </>
      )}

      <div className="draft-actions">
        {editing ? (
          <>
            <button className="btn btn-primary" onClick={() => review('approve')} disabled={pending}>Save and approve</button>
            <button className="btn btn-plain" onClick={() => setEditing(false)} disabled={pending}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" onClick={() => review('approve')} disabled={pending}>
              {pending ? 'Saving...' : 'Approve'}
            </button>
            <button className="btn btn-quiet" onClick={() => setEditing(true)} disabled={pending}>Edit</button>
            <button className="btn btn-plain" onClick={() => review('reject')} disabled={pending}>Reject</button>
          </>
        )}
        {error && <span className="error">{error}</span>}
      </div>
    </li>
  )
}

// The company's own sending mailbox: emails always open in this Gmail account, never a personal one
const SEND_FROM = process.env.NEXT_PUBLIC_SEND_FROM || 'kzstech000@gmail.com'
const onPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
function mailtoLink(lead, o, from) {
  // phones: open a new message in the mail app (choose kzstech000 in From); computers: Gmail compose in that account
  if (onPhone()) {
    const p = []
    if (o.subject) p.push(`subject=${encodeURIComponent(o.subject)}`)
    if (o.message_draft) p.push(`body=${encodeURIComponent(o.message_draft)}`)
    return `mailto:${lead?.email || ''}${p.length ? '?' + p.join('&') : ''}`
  }
  const q = new URLSearchParams({ authuser: from || SEND_FROM, view: 'cm', fs: '1', to: lead?.email || '' })
  if (o.subject) q.set('su', o.subject)
  if (o.message_draft) q.set('body', o.message_draft)
  return `https://mail.google.com/mail/?${q.toString()}`
}

function whatsappLink(lead, o) {
  let num = String(lead.whatsapp || lead.phone || '').replace(/\D/g, '')
  if (num.length === 8) num = '968' + num
  return `https://wa.me/${num}?text=${encodeURIComponent(o.message_draft || '')}`
}

// Asked once per page: which accounts can send by themselves (Gmail in Vercel + Settings > Email accounts)
let mailReadyPromise = null
const mailListeners = new Set()
function reloadMail() {
  mailReadyPromise = mailReady().catch(() => ({ ready: false, accounts: [], failed: true }))
  mailReadyPromise.then((x) => mailListeners.forEach((f) => f(x)))
}
function useMailReady(isAdmin) {
  const [r, setR] = useState(null)
  useEffect(() => {
    if (!isAdmin) return
    mailListeners.add(setR)
    if (!mailReadyPromise) reloadMail()
    else mailReadyPromise.then(setR)
    return () => { mailListeners.delete(setR) }
  }, [isAdmin])
  return r
}

// Settings: how many search credits are left (live from Tavily and Serper)
function SearchCredits() {
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = async () => {
    setBusy(true); setErr('')
    try {
      const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'usage' }), cache: 'no-store' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`)
      setD(j)
    } catch (e) { setErr(String(e.message || e)) } finally { setBusy(false) }
  }
  useEffect(() => { load() }, [])
  const n = (x) => (x == null ? '?' : Number(x).toLocaleString('en'))
  const row = (title, r, extra, link) => (
    <div className="settings-row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line, rgba(128,128,128,0.2))', paddingTop: '0.6rem' }}>
      <div>
        <strong>{title}</strong>
        <div className="sub">{extra}</div>
      </div>
      <div style={{ textAlign: 'right' }}>
        {!r ? <span className="muted small">Checking...</span>
          : !r.on ? <span className="muted small">Not switched on</span>
          : r.error ? <span className="muted small">{r.error} <a href={link} target="_blank" rel="noreferrer">Open site</a></span>
          : <>
              <strong style={{ fontSize: '1.4rem', color: r.limit && r.left / r.limit < 0.15 ? '#f05a5a' : undefined }}>{n(r.left)}</strong>
              <div className="sub">{r.limit ? `left of ${n(r.limit)} this month` : 'credits left'}</div>
            </>}
      </div>
    </div>
  )
  return (
    <section className="panel">
      <h2>Search credits</h2>
      <p className="muted small">Live from each provider. Map and Yellow Pages searches are free and not counted here.</p>
      {row('Tavily (email finder)', d?.tavily, '1 credit per email look up. Free plan refills monthly.', 'https://app.tavily.com')}
      {row('Hunter (checks candidate emails)', d?.hunter, '1 check per candidate email, so wrong addresses never bounce into his inbox. Free plan refills monthly.', 'https://hunter.io/dashboard')}
      {row('Serper (Google)', d?.serper, 'Google Maps search uses 3 credits. Web search uses 1. Free credits do not refill.', 'https://serper.dev/dashboard')}
      {err && <p className="error">{err}</p>}
      <div className="settings-row">
        <button type="button" className="btn btn-ghost" onClick={load} disabled={busy}>{busy ? 'Checking...' : 'Refresh'}</button>
        {d?.checked && <span className="sub">Checked {new Date(d.checked).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
      </div>
    </section>
  )
}

// Candidates: people whose CVs go out from their own Gmail (Settings > Candidates, picked on Find customers)
let candPromise = null
const candListeners = new Set()
function reloadCandidates() {
  candPromise = listCandidates().catch(() => ({ candidates: [], failed: true }))
  candPromise.then((x) => candListeners.forEach((f) => f(x)))
  return candPromise
}
function useCandidates(on = true) {
  const [r, setR] = useState(null)
  useEffect(() => {
    if (!on) return
    candListeners.add(setR)
    if (!candPromise) reloadCandidates()
    else candPromise.then(setR)
    return () => { candListeners.delete(setR) }
  }, [on])
  return r
}

// WhatsApp text for a candidate: how to keep "address not found" mails out of his inbox
const BOUNCE_FILTER_STEPS = `Salam

Please do this once in your Gmail so error mails stay out of your inbox

1 Open Gmail on a computer and type in the search bar
from:mailer-daemon

2 Click the filter icon at the end of the search bar then Create filter

3 Tick Skip the Inbox and tick Apply the label then choose New label and name it Bounced

4 Click Create filter

Thank you`

function sentListText(c) {
  const lines = (c.sent || []).map((x) => `${x.name || 'Company'}${x.email ? ` ${x.email}` : ''}`)
  return `Salam ${c.name.split(' ')[0]}

Your CV was sent to these ${lines.length} companies

${lines.join('\n')}

If any of them reply please answer them quickly`
}

function Candidates({ client }) {
  const data = useCandidates(true)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', jobTitle: '', email: '', password: '' })
  const [cv, setCv] = useState(null)
  const [stage, setStage] = useState('')
  const [msg, setMsg] = useState('')
  const [showSent, setShowSent] = useState(null)
  const [pending, startTransition] = useTransition()
  const inputRef = useRef(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const list = data?.candidates || []

  async function uploadCv(file) {
    setMsg('')
    if (!file) return
    if (!/\.(pdf|docx?|jpe?g|png|webp)$/i.test(file.name)) { setMsg('Use a PDF, Word or photo file for the CV.'); return }
    try {
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        const { shrinkToFit } = await import('@/lib/compressFile')
        setStage('Compressing...')
        file = await shrinkToFit(file, MAX_FILE_MB, (t) => setStage(t))
      }
      setStage('Uploading...')
      const { createClient } = await import('@/lib/supabase/client')
      const supabase = createClient()
      const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80)
      const path = `${client.id}/candidates/${Date.now()}-${safe}`
      const { error } = await supabase.storage.from('portfolios').upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (error) throw error
      const { data: pub } = supabase.storage.from('portfolios').getPublicUrl(path)
      setCv({ name: file.name, url: pub.publicUrl, path })
    } catch (e) { setMsg(`CV upload failed: ${String(e?.message || 'try again').slice(0, 120)}`) }
    setStage('')
    if (inputRef.current) inputRef.current.value = ''
  }

  function save() {
    setMsg('')
    startTransition(async () => {
      const r = await addCandidate({ ...f, cv })
      if (r?.error) { setMsg(r.error); return }
      setStage('Analyzing...')
      try {
        const an = await analyzeUpload({ url: cv.url, kind: 'resume' })
        if (!an.error) {
          await updateCandidate({ id: r.id, analysis: { niche: an.niche, summary: an.summary, how: an.how, targets: an.targets,
            person: f.name.trim() || an.person, headline: an.headline || f.jobTitle, highlights: an.highlights || [], phone: an.phone || '', location: an.location || '' } })
        }
      } catch { /* analyzed again when picked on Find customers */ }
      setStage('')
      setMsg(`Saved ${f.name}. Pick him on Find customers under Resume / CV.`)
      setF({ name: '', jobTitle: '', email: '', password: '' }); setCv(null); setOpen(false)
      reloadCandidates()
    })
  }
  function toggleFollowups(c) {
    startTransition(async () => {
      const r = await updateCandidate({ id: c.id, followups: !c.followups })
      setMsg(r?.error || (c.followups ? `Follow-ups off for ${c.name}.` : `Follow-ups on for ${c.name}. Bill him for this extra.`))
      reloadCandidates()
    })
  }
  function remove(c) {
    if (!window.confirm(`Remove ${c.name}? His saved Gmail password is deleted and his unsent drafts are cancelled.`)) return
    startTransition(async () => {
      const r = await removeCandidate({ id: c.id })
      setMsg(r?.error || `Removed ${c.name}. Ask him to delete the app password in his Google account too.`)
      reloadCandidates()
    })
  }
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); setMsg(done) } catch { setMsg('Could not copy on this device.') }
  }

  return (
    <section className="panel email-accounts">
      <h2>Candidates</h2>
      <p className="muted small">Each candidate's CV goes from his own Gmail, so replies reach him directly. The same company never gets two candidates' CVs within 7 days.</p>
      {!data && <p className="muted small">Loading...</p>}
      {data?.failed && (
        <div className="settings-row">
          <p className="error" style={{ margin: 0 }}>Could not load candidates. The dashboard was updated, so this page is old.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
        </div>
      )}
      {data?.error && <p className="error">{data.error}</p>}
      {data && !data.failed && (
        <ul className="acct-list">
          {list.map((c) => (
            <li key={c.id} style={{ flexDirection: 'column', alignItems: 'stretch', borderTop: '1px solid var(--hair-2)', paddingTop: '0.5rem' }}>
              <span><strong>{c.name}</strong>{c.job_title ? `, ${c.job_title}` : ''}</span>
              <span className="sub">{c.email}{c.cv_url ? <> · <a href={c.cv_url} target="_blank" rel="noreferrer">📎 {c.cv_name || 'CV'}</a></> : ''}</span>
              <label className="sub" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <input type="checkbox" checked={c.followups} disabled={pending} onChange={() => toggleFollowups(c)} />
                Follow-ups and reply checking (paid extra)
              </label>
              <span className="settings-row" style={{ margin: 0 }}>
                <button type="button" className="link-btn small" onClick={() => setShowSent(showSent === c.id ? null : c.id)}>
                  Sent to {c.sent.length} {c.sent.length === 1 ? 'company' : 'companies'}
                </button>
                {c.sent.length > 0 && <button type="button" className="link-btn small" onClick={() => copy(sentListText(c), `Copied ${c.name}'s list. Paste it in WhatsApp.`)}>Copy list for WhatsApp</button>}
                <button type="button" className="link-btn small" onClick={() => copy(BOUNCE_FILTER_STEPS, 'Copied the Gmail filter steps. Send them to him on WhatsApp.')}>Copy Gmail filter steps</button>
                <button type="button" className="link-btn small" disabled={pending} onClick={() => remove(c)}>Remove</button>
              </span>
              {showSent === c.id && (
                <ul className="sub" style={{ margin: '0.2rem 0 0.4rem 1rem' }}>
                  {c.sent.map((x, i) => <li key={i}>{x.name}{x.email ? ` (${x.email})` : ''}{x.at ? `, ${fmtDate(x.at)}` : ''}{x.status === 'replied' ? ' ✓ replied' : ''}</li>)}
                  {!c.sent.length && <li>Nothing sent yet.</li>}
                </ul>
              )}
            </li>
          ))}
          {!list.length && <li className="muted small">No candidates yet.</li>}
        </ul>
      )}
      {!open ? (
        <button type="button" className="btn btn-quiet" onClick={() => { setOpen(true); setMsg('') }}>+ Add candidate</button>
      ) : (
        <div className="acct-form">
          <input value={f.name} onChange={set('name')} placeholder="Full name as on the CV" maxLength={80} />
          <input value={f.jobTitle} onChange={set('jobTitle')} placeholder="Job title, e.g. Accountant" maxLength={80} />
          <input type="email" value={f.email} onChange={set('email')} placeholder="His Gmail (name@gmail.com)" autoComplete="off" />
          <input type="password" value={f.password} onChange={set('password')} placeholder="His Gmail app password (16 letters)" autoComplete="new-password" />
          <p className="sub">He creates it himself: turn on 2-Step Verification, then myaccount.google.com &gt; App passwords. It lets the dashboard send and read his email, so he should delete it when the service ends.</p>
          <button type="button" className="btn btn-quiet" disabled={Boolean(stage)} onClick={() => inputRef.current?.click()}>
            {stage === 'Uploading...' || stage === 'Compressing...' ? stage : cv ? `📎 ${cv.name} (change)` : 'Upload his CV (PDF, Word or photo)'}
          </button>
          <input ref={inputRef} type="file" accept={FILE_TYPES} hidden onChange={(e) => uploadCv(e.target.files?.[0])} />
          {stage === 'Analyzing...' && <p className="file-status file-status-busy">⏳ Analyzing his CV and choosing the right companies</p>}
          <div className="edit-actions">
            <button type="button" className="btn btn-brass" disabled={pending || !f.name || !f.email || !f.password || !cv} onClick={save}>{pending ? (stage || 'Testing and saving...') : 'Test Gmail and save'}</button>
            <button type="button" className="link-btn small" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className={/^(Saved|Copied|Follow-ups|Removed)/.test(msg) ? 'ok' : 'error'} role="status">{msg}</p>}
    </section>
  )
}

// Settings: connect more than one mailbox to send from (email + app password)
// Fixed: portfolio / company emails go from the company Gmail, resume emails from the personal Gmail
const COMPANY_FROM = 'kzstech000@gmail.com'
const RESUME_FROM = 'gemkam@gmail.com'
const ksFrom = (kind) => (kind === 'resume' ? RESUME_FROM : COMPANY_FROM)
function accountFor(accounts, kind, own = false) {
  const want = kind === 'resume' ? 'resume' : 'company'
  if (own) return accounts.find((a) => a.purpose === want) || accounts.find((a) => a.purpose === 'any') || accounts[0] || null
  return accounts.find((a) => a.email === ksFrom(kind)) || accounts.find((a) => a.purpose === want) || null
}
// The address emails go from, for whoever is signed in
function useFrom() {
  const { own } = useMe()
  const mail = useMailReady(own)
  return (kind) => (own ? accountFor(mail?.accounts || [], kind, true)?.email || 'your email (not connected yet)' : ksFrom(kind))
}
const PURPOSE_LABEL = { company: 'Company emails (portfolio, offers)', resume: 'Resume emails (job applications)', any: 'Any email' }
const MAIL_PROVIDERS = [['gmail', 'Gmail'], ['outlook', 'Outlook / Hotmail / Microsoft 365'], ['yahoo', 'Yahoo'], ['zoho', 'Zoho'], ['other', 'Other (company email)']]
// Names the company account can send as. Switch here before sending; replies keep coming to the same inbox.
const SENDER_NAMES = ['KS TECH LLC', 'Muscat Pack Supply']

function EmailAccounts() {
  const mail = useMailReady(true)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ provider: 'gmail', email: '', password: '', displayName: '', host: '', port: '587', purpose: 'company' })
  const [msg, setMsg] = useState('')
  const [pending, startTransition] = useTransition()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  function save() {
    setMsg('')
    startTransition(async () => {
      const e = f.email.trim().toLowerCase()
      const r = await addMailAccount({ ...f, purpose: e === COMPANY_FROM ? 'company' : e === RESUME_FROM ? 'resume' : 'any' })
      if (r?.error) { setMsg(r.error); return }
      setMsg(`Connected ${f.email}.`)
      setF({ ...f, email: '', password: '', displayName: '' }); setOpen(false); reloadMail()
    })
  }
  function remove(a) {
    startTransition(async () => {
      const r = await removeMailAccount({ id: a.id })
      setMsg(r?.error || `Removed ${a.email}.`); reloadMail()
    })
  }
  function changeSender(a, name) {
    if (!name || name === a.display_name) return
    startTransition(async () => {
      const r = await setSenderName({ id: a.id, name })
      setMsg(r?.error || `Saved. Company emails now go out as ${name}.`); reloadMail()
    })
  }
  const help = f.provider === 'gmail' ? 'Gmail: turn on 2-Step Verification, then myaccount.google.com > App passwords > create one. Paste the 16 letters here.'
    : f.provider === 'outlook' ? 'Outlook: account.microsoft.com > Security > Advanced options > App passwords (needs two-step verification).'
    : f.provider === 'other' ? 'Ask your email host for the SMTP server and port (often 465 or 587).'
    : 'Create an app password in your mailbox security settings and paste it here.'
  return (
    <section className="panel email-accounts">
      <h2>Email accounts</h2>
      <p className="muted small">Portfolio and company emails go from {COMPANY_FROM}. Resume emails go from {RESUME_FROM}. Add both here with their app passwords.</p>
      {!mail && <p className="muted small">Loading...</p>}
      {mail?.failed && (
        <div className="settings-row">
          <p className="error" style={{ margin: 0 }}>Could not load your saved accounts. The dashboard was updated, so this page is old. Your accounts are still saved.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
        </div>
      )}
      {mail && !mail.failed && (
        <ul className="acct-list">
          {mail.accounts.map((a) => (
            <li key={a.id}>
              <span><strong>{a.email}</strong>{a.display_name ? ` (${a.display_name})` : ''}{a.id === 'env' ? ', set in Vercel' : ''}</span>
              <span className="sub">{a.email === COMPANY_FROM ? 'Company emails (portfolio)' : a.email === RESUME_FROM ? 'Resume emails' : PURPOSE_LABEL[a.purpose || 'any']}</span>
              {a.email === COMPANY_FROM && a.id !== 'env' && (
                <label className="sender-switch">
                  <span className="sub">Send as</span>
                  <select value={SENDER_NAMES.includes(a.display_name) ? a.display_name : ''} disabled={pending}
                    onChange={(e) => changeSender(a, e.target.value)} aria-label="Sender name">
                    {!SENDER_NAMES.includes(a.display_name) && <option value="">{a.display_name || 'Choose a name'}</option>}
                    {SENDER_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              )}
              {a.id !== 'env' && <button type="button" className="link-btn small" disabled={pending} onClick={() => remove(a)}>Remove</button>}
            </li>
          ))}
          {mail.accounts.length === 0 && <li className="muted small">No account connected yet.</li>}
        </ul>
      )}
      {mail && !mail.tableReady && <p className="error">Run the email accounts SQL in Supabase once to add more accounts.</p>}
      {mail && !mail.canAdd && <p className="error">Add MAIL_SECRET in Vercel (any long random text) and redeploy to add accounts.</p>}
      {!open ? (
        <button type="button" className="btn btn-quiet" onClick={() => { setOpen(true); setMsg('') }}>+ Add email account</button>
      ) : (
        <div className="acct-form">
          <select value={f.provider} onChange={set('provider')} aria-label="Email provider">
            {MAIL_PROVIDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input type="email" value={f.email} onChange={set('email')} placeholder="Email address" autoComplete="off" />
          <input type="password" value={f.password} onChange={set('password')} placeholder="App password (not your normal password)" autoComplete="new-password" />
          <input value={f.displayName} onChange={set('displayName')} placeholder="Sender name (optional), e.g. KS TECH LLC" maxLength={80} />

          {f.provider === 'other' && (
            <span className="inline-fields">
              <input value={f.host} onChange={set('host')} placeholder="SMTP server, e.g. mail.yourcompany.com" />
              <input value={f.port} onChange={set('port')} placeholder="Port" inputMode="numeric" style={{ maxWidth: '6rem' }} />
            </span>
          )}
          <p className="sub">{help}</p>
          <div className="edit-actions">
            <button type="button" className="btn btn-brass" disabled={pending || !f.email || !f.password} onClick={save}>{pending ? 'Testing and saving...' : 'Test and connect'}</button>
            <button type="button" className="link-btn small" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className={/^(Connected|Removed|Saved)/.test(msg) ? 'ok' : 'error'} role="status">{msg}</p>}
    </section>
  )
}

function ApprovedRow({ o, lead, isAdmin, bulk }) {
  const { own } = useMe()
  const fromFor = useFrom()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [opened, setOpened] = useState(false)
  const mail = useMailReady(isAdmin)
  const direct = isAdmin && mail?.ready && o.channel === 'email' && lead?.email && accountFor(mail?.accounts || [], o.file_kind, own)
  const accounts = mail?.accounts || []
  const [from, setFrom] = useState('')
  // kzstech000@gmail.com first, unless another account was picked on purpose
  // resume emails go from the account set for resumes, company emails from the company account
  useEffect(() => { setFrom(accountFor(accounts, o.file_kind, own)?.id || '') }, [mail, o.file_kind])
  const fromEmail = accounts.find((a) => a.id === from)?.email
  const [showMail, setShowMail] = useState(false)

  function done(fn) {
    setError('')
    startTransition(async () => {
      const res = await fn({ id: o.id })
      if (res?.error) setError(res.error)
    })
  }

  return (
    <li className="approved-row">
      <span className="approved-info">
        <span className="biz">{lead?.business_name || 'Lead'}
          {bulk?.state === 'sending' && <span className="bulk-pill bulk-sending"> Sending...</span>}
          {bulk?.state === 'sent' && <span className="bulk-pill bulk-sent"> ✓ Sent</span>}
          {bulk?.state === 'error' && <span className="bulk-pill bulk-error"> Not sent</span>}
        </span>
        {bulk?.state === 'error' && <span className="error">{bulk.msg}</span>}
        <span className="sub">Approved {fmtDate(o.reviewed_at)}{o.subject ? `, ${o.subject}` : ''}</span>
        {o.attachment_name && <span className="draft-attach">📎 Attached: {o.attachment_name}</span>}
        {o.channel === 'email' && (o.candidate_id
          ? <span className="sub">Sends from the candidate's own Gmail{o.sender_name ? ` (${o.sender_name})` : ''}</span>
          : <span className="sub">Sends from {fromFor(o.file_kind)}{isAdmin && mail && !accountFor(accounts, o.file_kind, own) ? ' (add it in Settings > Email accounts first)' : ''}</span>)}
        {o.channel === 'email' && <button type="button" className="link-btn small" onClick={() => setShowMail(!showMail)}>{showMail ? 'Hide email' : 'View email before sending'}</button>}
      </span>
      <span className="approved-actions">
        {o.channel === 'whatsapp' && (lead?.whatsapp || lead?.phone) ? (
          <a className="btn btn-quiet" href={whatsappLink(lead, o)} target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>
            Send on WhatsApp{o.language === 'ur' ? ' (Urdu)' : ''}
          </a>
        ) : direct ? (
          <>
            <button className="btn btn-primary" disabled={pending} onClick={() => done(({ id }) => sendEmailNow({ id, accountId: from }))}>
              {pending ? 'Sending...' : `Send now${o.attachment_name ? ' with file' : ''}`}
            </button>
          </>
        ) : lead?.email ? (
          <>
            {o.attachment_url && (
              <a className="btn btn-quiet" href={o.attachment_url} target="_blank" rel="noreferrer" download={o.attachment_name || true}>
                Download file
              </a>
            )}
            <a className="btn btn-quiet" href={mailtoLink(lead, o, own ? accountFor(accounts, o.file_kind, true)?.email : null)} target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>
              Open in mail app
            </a>
          </>
        ) : (
          <span className="sub">No {o.channel === 'whatsapp' ? 'WhatsApp number' : 'email address'} for this lead</span>
        )}
        {isAdmin && (
          <button type="button" className="btn btn-danger" disabled={pending}
            onClick={() => { if (window.confirm(`Reject the email to ${lead?.business_name || 'this lead'}? It will not be sent.`)) done(rejectApproved) }}>
            Reject
          </button>
        )}
        {!direct && (
          <button className={opened ? 'btn btn-primary' : 'btn btn-plain'} disabled={pending}
            onClick={() => done(isAdmin ? markSent : clientMarkSent)}>
            {pending ? 'Saving...' : "I've sent it"}
          </button>
        )}
      </span>
      {!direct && o.channel === 'email' && lead?.email && o.attachment_name && (
        <p className="error">The mail app cannot attach the {o.file_kind === 'resume' ? 'resume' : 'file'} by itself, so it opens without it. To send with the file attached in one tap, connect {fromFor(o.file_kind)} in Settings &gt; Email accounts (Gmail app password). For now: tap Download file, then attach it in Gmail before sending.</p>
      )}
      {showMail && (
        <div className="mail-preview">
          <p className="sub"><strong>From:</strong> {o.sender_name ? `${o.sender_name} ` : ''}&lt;{fromFor(o.file_kind)}&gt;</p>
          <p className="sub"><strong>To:</strong> {lead?.email || 'no email'}</p>
          {lead?.email && ['mismatch', 'fake'].includes(emailMatch(lead.email, lead.business_name, lead.website)) && <p className="error">This email looks like another company's. Sending is blocked until you fix it on the lead.</p>}
          <p className="sub"><strong>Subject:</strong> {o.subject}</p>
          {o.attachment_name && <p className="sub"><strong>Attachment:</strong> {o.attachment_name}</p>}
          <p className="draft-body">{o.message_draft}</p>
          {!o.attachment_name && /\/portfolios\//.test(o.message_draft || '') && <p className="error">Old email with a link instead of the file. Use "Rewrite" above.</p>}
        </div>
      )}
      {error && <span className="error">{error}</span>}
    </li>
  )
}

// Admin: fix a lead's email (e.g. when it belongs to another company)
function LeadEmailEdit({ lead }) {
  const [v, setV] = useState(lead.email || '')
  const [msg, setMsg] = useState('')
  const [pending, startTransition] = useTransition()
  const bad = v && ['mismatch', 'fake'].includes(emailMatch(v, lead.business_name, lead.website))
  return (
    <span className="lead-email-edit">
      <input type="email" value={v} onChange={(e) => { setV(e.target.value); setMsg('') }} aria-label="Lead email" placeholder="email@company.com" />
      {v.trim().toLowerCase() !== (lead.email || '') && (
        <button type="button" className="btn btn-quiet" disabled={pending}
          onClick={() => startTransition(async () => { const r = await updateLeadEmail({ id: lead.id, email: v }); setMsg(r?.error || 'Saved.') })}>
          {pending ? 'Saving...' : 'Save email'}
        </button>
      )}
      {bad && <span className="error small">Looks like another company's email.</span>}
      {msg && <span className={msg === 'Saved.' ? 'ok small' : 'error small'}>{msg}</span>}
    </span>
  )
}

function LeadPanel({ lead, isAdmin, outreach, followups, dupOf, onOpenLead, visits, showVisits, isDemo, onEmail, onClose }) {
  const [status, setStatus] = useState(lead.status)
  const [notes, setNotes] = useState(lead.notes || '')
  const [message, setMessage] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function save() {
    setMessage('')
    startTransition(async () => {
      const res = await updateLead({ id: lead.id, status, notes })
      setMessage(res?.error || 'Saved')
    })
  }

  function toggleFollowup(f) {
    startTransition(async () => {
      await completeFollowup({ id: f.id, done: !f.done })
    })
  }

  return (
    <div className="overlay" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={lead.business_name} onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <p className="sub">{lead.ref_code}{lead.area ? `, ${lead.area}` : ''}</p>
            <h2>{lead.business_name}</h2>
            <WhyLead lead={lead} />
          </div>
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>

        <div className="drawer-body">
          {lead.do_not_contact && (
            <p className="dnc-note" role="status">
              <strong>Do not contact.</strong> {lead.dnc_reason || 'Asked not to be contacted'}
              {lead.dnc_at ? ` (since ${fmtDate(lead.dnc_at)})` : ''}. No emails or follow-ups will be written for this business.
            </p>
          )}
          {dupOf && <DuplicateNote lead={lead} dupOf={dupOf} isAdmin={isAdmin} onOpenLead={onOpenLead} />}

          <div className="contact-row">
            {!lead.do_not_contact && (
              <button className="btn btn-primary" onClick={onEmail}>
                {outreach.some((o) => o.status === 'draft') ? 'Email: review draft' : 'Email'}
              </button>
            )}
            {!isDemo && lead.phone && <a className="btn btn-quiet" href={`tel:${lead.phone.replace(/\s/g, '')}`}>Call</a>}
            {!isDemo && lead.phone && <a className="btn btn-quiet" href={`https://wa.me/${lead.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            {!isDemo && lead.google_maps_url && <a className="btn btn-quiet" href={lead.google_maps_url} target="_blank" rel="noreferrer">Map</a>}
            {!isDemo && lead.website && <a className="btn btn-quiet" href={lead.website} target="_blank" rel="noreferrer">Website</a>}
          </div>

          <dl className="facts">
            {lead.category && (<><dt>Type</dt><dd>{lead.category.replace(/_/g, ' ')}</dd></>)}
            {lead.phone && (<><dt>Phone</dt><dd>{lead.phone}</dd></>)}
            {(lead.email || isAdmin) && (<><dt>Email</dt><dd>{isAdmin ? <LeadEmailEdit lead={lead} /> : lead.email}</dd></>)}
            {lead.problem_found && (<><dt>Opportunity</dt><dd>{lead.problem_found}</dd></>)}
            {lead.problem_evidence && (<><dt>Evidence</dt><dd>{lead.problem_evidence}</dd></>)}
            {lead.suggested_service && (<><dt>Offer</dt><dd>{lead.suggested_service}</dd></>)}
            {lead.score != null && (<><dt>Score</dt><dd>{lead.score} / 10</dd></>)}
            {showVisits && (<><dt>Link opens</dt><dd>{visits}</dd></>)}
          </dl>

          {!isDemo && !lead.do_not_contact && <ResultButtons lead={lead} />}

          {isAdmin && !isDemo && !lead.do_not_contact && <DraftForm lead={lead} />}

          <section className="drawer-section">
            <h3>Status and notes</h3>
            {isAdmin ? (
              <div className="edit">
                <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lead status">
                  {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
                </select>
                <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes about this lead" aria-label="Notes" />
                <div className="edit-actions">
                  <button className="btn btn-primary" onClick={save} disabled={pending}>
                    {pending ? 'Saving...' : 'Save changes'}
                  </button>
                  {message && <span className={message === 'Saved' ? 'ok' : 'error'} role="status">{message}</span>}
                </div>
              </div>
            ) : (
              <>
                <p><span className={`pill pill-${lead.status}`}>{STATUS[lead.status] || lead.status}</span></p>
                {lead.notes && <p className="note">{lead.notes}</p>}
              </>
            )}
          </section>

          <section className="drawer-section">
            <h3>Messages</h3>
            {outreach.length === 0 ? (
              <p className="empty">No message sent yet.</p>
            ) : (
              <ul className="msgs">
                {outreach.map((o) => (
                  <li key={o.id} className="msg">
                    <p className="msg-meta">
                      {CHANNEL[o.channel] || o.channel}
                      {o.language && o.language !== 'en' ? `, ${LANG_LABEL[o.language] || o.language}` : ''}
                      {o.sent_at ? `, sent ${fmtDate(o.sent_at)}` : o.status === 'rejected' ? ', cancelled' : ', draft'}
                      {o.replied_at ? `, replied ${fmtDate(o.replied_at)}` : ''}
                    </p>
                    {o.subject && <p className="sub"><strong>Subject:</strong> {o.subject}</p>}
                    {o.channel === 'email' && (o.attachment_name
                      ? <p className="draft-attach">📎 Attached: {o.attachment_name}</p>
                      : <p className="sub">No file attached</p>)}
                    <p className="msg-text" dir={RTL.includes(o.language) ? 'rtl' : undefined}>{o.message_sent || o.message_draft}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="drawer-section">
            <h3>Follow-ups</h3>
            {followups.length === 0 ? (
              <p className="empty">No follow-ups scheduled.</p>
            ) : (
              <ul className="msgs">
                {followups.map((f) => (
                  <li key={f.id} className={f.done ? 'msg done' : 'msg'}>
                    <p className="msg-meta">
                      {f.done ? 'Done' : `Due ${fmtDate(f.due_date)}`}
                    </p>
                    {f.draft_message && <p className="msg-text">{f.draft_message}</p>}
                    {!isDemo && isAdmin && !f.done && <SendFollowupButton f={f} />}
                    {!isDemo && (
                      <button className="btn btn-quiet" onClick={() => toggleFollowup(f)} disabled={pending}>
                        {f.done ? 'Mark not done' : 'Mark done'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!isDemo && <DncSection lead={lead} isAdmin={isAdmin} />}
        </div>
      </aside>
    </div>
  )
}

// Pilot and package prices shown at the end of each demo. Change the numbers here.
const PLANS = {
  leadgen: [
    { name: 'Starter', price: 'from 60 OMR', per: 'per month', points: ['Up to 40 new businesses a month', 'A personal first email for each one', 'You approve and send from your own email', 'Monthly PDF report'] },
    { name: 'Growth', price: 'from 150 OMR', per: 'per month', featured: true, points: ['Up to 100 new businesses a month', 'Emails and follow-ups written for you', 'Reply tracking and reminders', 'Weekly results'] },
    { name: 'Pro', price: 'from 240 OMR', per: 'per month', points: ['Up to 200 new businesses a month', 'Sending done for you from your company mailbox', 'English, Arabic and Urdu messages', 'Priority support'] },
  ],
  quotes: [
    { name: 'Starter', price: 'from 80 OMR', per: 'per month', points: ['Up to 30 open quotes tracked a month', 'One polite follow-up for each quiet quote', 'You approve and send from your own email', 'Monthly PDF report'] },
    { name: 'Growth', price: 'from 100 OMR', per: 'per month', featured: true, points: ['Up to 80 open quotes tracked a month', 'Two follow-ups per quote until they decide', 'Serious buyers marked apart from price checkers', 'Weekly results'] },
    { name: 'Pro', price: 'from 150 OMR', per: 'per month', points: ['Up to 200 open quotes tracked a month', 'Email and WhatsApp follow-ups', 'English and Arabic messages', 'Priority support'] },
  ],
  booking: [
    { name: 'Starter', price: 'from 60 OMR', per: 'per month', points: ['Up to 40 enquiries a month', 'A booking invitation with two free times', 'You approve and send from your own WhatsApp', 'Monthly PDF report'] },
    { name: 'Growth', price: 'from 80 OMR', per: 'per month', featured: true, points: ['Up to 100 enquiries a month', 'A reminder for everyone who stays quiet', 'Booked and attended tracking', 'Weekly results'] },
    { name: 'Pro', price: 'from 130 OMR', per: 'per month', points: ['Up to 250 enquiries a month', 'WhatsApp, Instagram and website enquiries', 'English and Arabic messages', 'Priority support'] },
  ],
}
const PILOT_TEXT = (kind) => `Good day Kamran, I saw the KS Tech ${DEMO_TYPE_LABEL[kind] || 'agent'} demo and would like to start a pilot.`

function DemoPrices({ kind }) {
  return (
    <section className="panel prices" aria-label="Packages">
      <p className="guide-kicker">Ready to start?</p>
      <h2>{DEMO_TYPE_LABEL[kind] || 'Agent'} packages: start with a one-month pilot</h2>
      <p className="muted">Setup from 30 OMR, 3-month minimum after the pilot. We guarantee the work gets done every week; the sales are yours to close.</p>
      <div className="plan-grid">
        {(PLANS[kind] || PLANS.leadgen).map((p) => (
          <div key={p.name} className={p.featured ? 'plan plan-featured' : 'plan'}>
            {p.featured && <span className="plan-badge">Most chosen</span>}
            <h3>{p.name}</h3>
            <p className="plan-price">{p.price}</p>
            <p className="sub">{p.per}</p>
            <ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="plan-cta">
        <a className="btn btn-brass btn-lg" href={`https://wa.me/96897312049?text=${encodeURIComponent(PILOT_TEXT(kind))}`} target="_blank" rel="noreferrer">
          Start a pilot on WhatsApp
        </a>
        <a className="btn btn-quiet" href="tel:+96897312049">Call +968 9731 2049</a>
      </div>
    </section>
  )
}

const RESULTS = [
  { status: 'replied', label: 'They replied' },
  { status: 'meeting', label: 'Meeting booked' },
  { status: 'won', label: 'Won' },
  { status: 'lost', label: 'Not interested' },
]

function ResultButtons({ lead }) {
  const [pick, setPick] = useState(null)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState('')
  const [pending, startTransition] = useTransition()
  const contacted = CONTACTED.includes(lead.status)

  function save() {
    setMsg('')
    startTransition(async () => {
      const res = await setResult({ id: lead.id, status: pick, note })
      if (res?.error) setMsg(res.error)
      else { setMsg('Saved'); setPick(null); setNote('') }
    })
  }

  return (
    <section className="drawer-section">
      <h3>What happened?</h3>
      {!contacted && <p className="muted small">Use these after the message is sent.</p>}
      <div className="result-row">
        {RESULTS.map((r) => (
          <button key={r.status} type="button"
            className={pick === r.status ? 'btn btn-primary' : lead.status === r.status ? 'btn btn-quiet is-current' : 'btn btn-plain'}
            onClick={() => { setPick(r.status); setMsg('') }} disabled={pending}>
            {r.label}
          </button>
        ))}
      </div>
      {pick && (
        <div className="edit">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
            placeholder={pick === 'meeting' ? 'When, e.g. Tuesday 11am at their office' : 'Short note (optional)'} aria-label="Note" />
          <div className="edit-actions">
            <button className="btn btn-primary" onClick={save} disabled={pending}>{pending ? 'Saving...' : 'Save'}</button>
            <button className="btn btn-plain" onClick={() => setPick(null)} disabled={pending}>Cancel</button>
          </div>
        </div>
      )}
      {pick === 'lost' && <p className="muted small">If they asked you to stop contacting them, use "Do not contact" below instead.</p>}
      {msg && <p className={msg === 'Saved' ? 'ok' : 'error'} role="status">{msg}</p>}
    </section>
  )
}

function DraftForm({ lead }) {
  const me = useMe()
  const hasPhone = Boolean(lead.whatsapp || lead.phone)
  const [open, setOpen] = useState(false)
  const [channel, setChannel] = useState(lead.email ? 'email' : hasPhone ? 'whatsapp' : 'email')
  const [language, setLanguage] = useState('en')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [msg, setMsg] = useState('')
  const [pending, startTransition] = useTransition()

  function save() {
    setMsg('')
    startTransition(async () => {
      const res = await addDraft({ leadId: lead.id, channel, language, subject, message })
      if (res?.error) setMsg(res.error)
      else { setMsg('Draft saved. It is waiting for approval.'); setMessage(''); setSubject(''); setOpen(false) }
    })
  }

  return (
    <section className="drawer-section">
      <h3>Write a message</h3>
      {!open ? (
        <>
          <button className="btn btn-quiet" onClick={() => { setOpen(true); setMsg('') }}>+ New draft</button>
          {msg && <p className="ok" role="status">{msg}</p>}
        </>
      ) : (
        <div className="edit">
          <div className="inline-fields">
            <select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Channel">
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
            <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Language">
              <option value="en">English</option>
              <option value="ar">Arabic</option>
              <option value="ur">Urdu</option>
            </select>
          </div>
          {channel === 'email' && (
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" maxLength={200} />
          )}
          <textarea rows={7} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message"
            dir={RTL.includes(language) ? 'rtl' : undefined} placeholder={me.own ? `Good day. I'm ${me.name}...` : "Good day. I'm Kamran Zia Siddiquee, owner of KS TECH LLC..."} />
          {channel === 'email' && !lead.email && <p className="muted small">This lead has no email address yet. Add it before sending.</p>}
          {channel === 'whatsapp' && !hasPhone && <p className="muted small">This lead has no phone number yet.</p>}
          <div className="edit-actions">
            <button className="btn btn-primary" onClick={save} disabled={pending || !message.trim()}>
              {pending ? 'Saving...' : 'Save draft for approval'}
            </button>
            <button className="btn btn-plain" onClick={() => setOpen(false)} disabled={pending}>Cancel</button>
          </div>
          {msg && <p className="error" role="alert">{msg}</p>}
        </div>
      )}
    </section>
  )
}

const LEAD_FIELDS = [
  ['business_name', 'Business name *', 'text'],
  ['category', 'Type, e.g. restaurant, clinic', 'text'],
  ['area', 'Area, e.g. Al Khuwair', 'text'],
  ['phone', 'Phone', 'tel'],
  ['email', 'Email', 'email'],
  ['website', 'Website', 'url'],
  ['google_maps_url', 'Google Maps link', 'url'],
]

function AddLeadForm({ clientId, service, onDone, onOpenLead }) {
  const [f, setF] = useState({ source: 'google_maps', score: '7' })
  const [matches, setMatches] = useState(null)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setMatches(null) }

  function submit(force) {
    setError('')
    startTransition(async () => {
      if (!force) {
        const chk = await checkDuplicates({ clientId, name: f.business_name, phone: f.phone, email: f.email })
        if (chk?.matches?.length) { setMatches(chk.matches); return }
      }
      const res = await addLead({ ...f, clientId, service })
      if (res?.error) { setError(res.error); return }
      onDone(res.lead?.id)
    })
  }

  return (
    <div className="add-lead">
      <div className="panel-head">
        <h3>New lead: {DEMO_TYPE_LABEL[service]}</h3>
        <button className="btn btn-plain" onClick={() => onDone(null)} disabled={pending}>Cancel</button>
      </div>
      <div className="add-grid">
        {LEAD_FIELDS.map(([k, label, type]) => (
          <label key={k}>
            <span>{label}</span>
            <input type={type} value={f[k] || ''} onChange={set(k)} required={k === 'business_name'} />
          </label>
        ))}
        <label>
          <span>Found via</span>
          <select value={f.source} onChange={set('source')}>
            <option value="google_maps">Google Maps and reviews</option>
            <option value="yellow_pages">Yellow Pages Oman</option>
            <option value="instagram">Instagram</option>
            <option value="website">Their website</option>
            <option value="visit">In-person visit</option>
            <option value="referral">Referral</option>
          </select>
        </label>
        <label>
          <span>Match score (1 to 10)</span>
          <input type="number" min={1} max={10} value={f.score || ''} onChange={set('score')} />
        </label>
      </div>
      <div className="add-grid add-wide">
        <label><span>Problem spotted</span><input value={f.problem_found || ''} onChange={set('problem_found')} placeholder="e.g. Customers complain they cannot book online" /></label>
        <label><span>Evidence</span><input value={f.problem_evidence || ''} onChange={set('problem_evidence')} placeholder="e.g. 4 Google reviews mention no reply on WhatsApp" /></label>
        <label><span>What we offer them</span><input value={f.suggested_service || ''} onChange={set('suggested_service')} /></label>
        <label><span>Why this lead (shown to the client)</span><textarea rows={2} value={f.why_chosen || ''} onChange={set('why_chosen')} /></label>
      </div>

      {matches && (
        <div className="dup-note" role="alert">
          <p><strong>This may already be in your leads:</strong></p>
          <ul className="plain-list">
            {matches.map((m) => (
              <li key={m.id}>
                <button className="link-btn" onClick={() => onOpenLead(m.id)}>{m.ref_code}, {m.business_name}</button>
                {' '}<span className="sub">(same {m.matched_on}{m.do_not_contact ? ', on do-not-contact list' : ''})</span>
              </li>
            ))}
          </ul>
          <button className="btn btn-plain" onClick={() => submit(true)} disabled={pending}>It is a different business, add anyway</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!matches && (
        <div className="edit-actions">
          <button className="btn btn-primary" onClick={() => submit(false)} disabled={pending || !f.business_name?.trim()}>
            {pending ? 'Checking...' : 'Add lead'}
          </button>
        </div>
      )}
    </div>
  )
}

// Running clock for a search: 0:42, then the final time when it ends
function Elapsed({ from, to }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (to) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [to])
  const secs = Math.max(0, Math.round(((to || now) - from) / 1000))
  const txt = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  return <span className={to ? 'elapsed' : 'elapsed elapsed-on'} title={to ? 'Time the search took' : 'Time searching so far'}>{to ? `took ${txt}` : txt}</span>
}

function LiveResults({ live, isDemo, service, clientId, onRetry, onStop, clientName, onClear, onSaved, attachment, country = DEFAULT_COUNTRY }) {
  const [all, setAll] = useState(false)
  const [picked, setPicked] = useState({})
  const [withDrafts, setWithDrafts] = useState(true)
  const [msg, setMsg] = useState('')
  const [pending, startTransition] = useTransition()
  const items = all ? live.items : live.items.slice(0, 8)
  const pickedList = live.items.filter((b) => picked[b.id])

  // new results: pre-tick the strong matches
  useEffect(() => {
    const p = {}
    for (const b of live.items) if (b.score >= 8) p[b.id] = true
    setPicked(p)
    setMsg('')
  }, [live.items])

  const [pdfBusy, setPdfBusy] = useState(false)
  async function downloadPdf() {
    setPdfBusy(true)
    try {
      const { downloadSearchResults } = await import('@/lib/searchReport')
      await downloadSearchResults({ live, clientName })
    } catch { setMsg('Could not create the PDF. Try again.') }
    setPdfBusy(false)
  }

  function save() {
    setMsg('')
    startTransition(async () => {
      // the file goes only with a search that looked for its right person (HR for a resume, GM / admin for a portfolio)
      const file = attachment && live.fileKind === attachment.kind ? attachment : null
      const res = await addFoundLeads({ clientId, service, items: pickedList.map(({ tags, ...b }) => b), withDrafts, searchedNear: live.near || live.where, runId: live.runId || null, searchLabel: live.searchLabel || null, attachment: file, country })
      if (res?.error) { setMsg(res.error); return }
      setMsg(`Saved ${res.added} lead${res.added === 1 ? '' : 's'}${res.drafts ? ` and ${res.drafts} draft${res.drafts === 1 ? '' : 's'} for approval` : ''}${res.dup ? `. ${res.dup} look like duplicates, check the tags` : ''}${res.gap ? `. ${res.gap} skipped: another candidate's CV went there in the last 7 days` : ''}${res.noFile ? `. ${res.noFile} have no email, so no message was written (kept as leads for a visit or call)` : ''}.`)
      setPicked({})
      onSaved()
    })
  }

  const title = live.status === 'noplace' ? `"${live.where}" not found`
    : `Real ${live.label || 'businesses'} near ${live.where}`

  return (
    <section className="panel live-results" aria-label="Live search results">
      <div className="panel-head">
        <h2>
          <span className="live-pill"><span className="live-pill-dot" aria-hidden="true" />Live</span>{' '}
          {title}{' '}
          {live.startedAt && <Elapsed from={live.startedAt} to={live.status === 'loading' ? null : live.endedAt} />}
          {live.status !== 'noplace' && (live.items?.length > 0 || live.status !== 'loading') && (
            <span className="found-count">{live.status === 'loading' ? `${live.items.length} found so far` : `Found ${live.items.length} ${live.items.length === 1 ? 'company' : 'companies'}`}</span>
          )}
        </h2>
        <span className="inline-fields">
          {live.status !== 'loading' && <button className="btn btn-plain" onClick={onRetry}>Search again</button>}
          {live.status !== 'loading' && live.items.length > 0 && (
            <button className="btn btn-quiet" disabled={pdfBusy} onClick={downloadPdf}>{pdfBusy ? 'Creating PDF...' : 'Download results (PDF)'}</button>
          )}
          {!isDemo && <button className="btn btn-plain" onClick={onClear} disabled={live.status === 'loading'}>Close</button>}
        </span>
      </div>
      <p className="muted small">
        Found right now from public map listings{live.km ? ` up to ${live.km} km` : ' within about 2 km'}.{' '}
        {isDemo
          ? 'Shown for this demo only, nothing is saved. The 6 leads below are worked examples of what the agent does next.'
          : 'Tick the ones you want and save them as leads. Nothing is saved until you do.'}
      </p>

      {live.status === 'loading' && <p className="empty">{live.step || 'Finding the place and searching map listings...'}{live.items.length ? ` ${live.items.length} found so far.` : ''}</p>}
      {live.status === 'noplace' && (
        <p className="error">The map does not know that place name. Check the spelling, e.g. Al Khuwair, Qurum, Ghubrah, Bousher, Ruwi, Seeb, Al Mawaleh.</p>
      )}
      {live.status === 'error' && <p className="error">The live map search is busy right now. Try "Search again" in a moment.{live.reason ? ` (${live.reason})` : ''}</p>}
      {live.status === 'done' && live.expandedFrom != null && <p className="muted small">Fewer than {live.wanted} found within {live.expandedFrom} km, so the agent widened the search to {live.km} km.</p>}
      {live.status === 'done' && live.totalFound > live.items.length && <p className="muted small">{live.items.some((b) => b.audienceFor)
        ? `Showing the best for each type of buyer (${live.items.length} of ${live.totalFound} found), with phone and website first.`
        : `Showing the best ${live.items.length} of ${live.totalFound} found. Choose more leads per search to see more.`}</p>}
      {live.status === 'done' && !isDemo && live.items.some((b) => b.audienceFor) && live.items.length < live.wanted && (
        <p className="muted small">Only {live.items.length} of {live.wanted} leads have a proper email (named person or department, not info@ or contact@). Businesses without one were left out. Try a bigger distance or change a target audience.</p>
      )}
      {live.status === 'done' && live.fileKind === 'portfolio' && (
        <p className="muted small">Portfolio emails go only to micro and small companies (1 to 50 staff), which usually have no IT department.{live.bigSkipped ? ` ${live.bigSkipped} medium or large companies were left out.` : ''} Sizes are estimates from the listings (name, chain, branches, reviews, website, email).</p>
      )}
      {live.status === 'done' && live.noEmail > 0 && <p className="muted small">{live.noEmail} businesses had no email, so they are not shown.</p>}
      {live.stopped && <p className="muted small">Search stopped. Showing the {live.items.length} found before you stopped it.</p>}
      {live.status === 'done' && live.items.length === 0 && (
        <p className="empty">No listed {live.label || 'businesses'} found here. Try a bigger distance, e.g. +20 km.</p>
      )}

      {live.items.length > 0 && (
        <>
          <ul className="live-list">
            {items.map((b) => (
              <li key={b.id} className={picked[b.id] ? 'live-item live-picked' : 'live-item'}>
                {!isDemo && (
                  <input type="checkbox" className="live-check" checked={Boolean(picked[b.id])}
                    onChange={(e) => setPicked({ ...picked, [b.id]: e.target.checked })} aria-label={`Select ${b.name}`} />
                )}
                <div className="live-main">
                  <a className="biz" href={b.mapUrl} target="_blank" rel="noreferrer">{b.name}</a>
                  {b.size && <span className={`size-badge size-${b.size.size}`} title={`Estimated ${b.size.staff}: ${b.size.why}`}>{b.size.label} company (est. {b.size.staff})</span>}
                  <span className="sub">{b.type}{b.area ? `, ${b.area}` : ''}, {b.km == null ? 'from Yellow Pages Oman' : b.km < 1 ? `${Math.round(b.km * 1000)} m away` : `${b.km.toFixed(1)} km away`}</span>
                  {(isDemo || b.audienceFor) && <span className="live-offer">{b.audienceFor ? 'Why they buy' : 'Fit'}: {b.offer}</span>}
                  {!isDemo && (b.phone || b.email) && <span className="live-offer">{[b.phone, b.email].filter(Boolean).join(', ')}</span>}
                  {!isDemo && b.email && b.contact && live.fileKind && <span className="sub">Send to: {b.contact}</span>}
                  {!isDemo && b.email && b.emailFrom && <a className="sub" href={b.emailFrom} target="_blank" rel="noreferrer">Email found on: {b.emailHow || 'web'}</a>}
                  {!isDemo && !b.email && live.status === 'done' && <span className="sub">No public email found</span>}
                  {b.gaps.length > 0 && (
                    <span className="tags">{b.gaps.map((g) => <span key={g} className="tag tag-due">{g}</span>)}</span>
                  )}
                </div>
                <span className="live-score" title="Match score">{b.score}<span className="sub">/10</span></span>
              </li>
            ))}
          </ul>
          {live.items.length > 8 && (
            <button className="link-btn small" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${live.items.length}`}
            </button>
          )}
        </>
      )}
      {!isDemo && live.items.length > 0 && live.status !== 'done' && (
        <p className="muted small">Saving opens when the search has finished.</p>
      )}
      {!isDemo && live.items.length > 0 && live.status === 'done' && (
        <div className="live-save">
          <label className="mb-check">
            <input type="checkbox" checked={withDrafts} onChange={(e) => setWithDrafts(e.target.checked)} />
            <span>{attachment && live.fileKind === attachment.kind
              ? `Also write an email for each with your ${attachment.kind === 'resume' ? 'resume' : 'company portfolio'} link (${attachment.name}). You approve them before anything is sent.`
              : 'Also write a first email for each. You approve them before anything is sent.'}</span>
          </label>
          <div className="edit-actions">
            <button className="btn btn-brass" onClick={save} disabled={pending || pickedList.length === 0}>
              {pending ? 'Saving...' : `Save ${pickedList.length} as ${DEMO_TYPE_LABEL[service].toLowerCase()} leads`}
            </button>
            <button className="link-btn small" onClick={() => {
              const p = {}; for (const b of live.items) p[b.id] = true; setPicked(p)
            }}>Select all {live.items.length}</button>
          </div>
          {msg && <p className="ok" role="status">{msg}</p>}
        </div>
      )}
      <p className="fine">Data: {live.items.some((b) => b.source === "google_maps") ? "Google Maps, " : ""}{live.items.some((b) => b.source === "yellow_pages") ? "Yellow Pages Oman, " : ""}OpenStreetMap contributors.</p>
    </section>
  )
}

// Admin: upload a resume or a company portfolio. The search then finds the right person for it:
// resume -> HR, then general manager / administrator. Portfolio -> general manager / administrator, never HR.
const FILE_TYPES = '.pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp'
const MAX_FILE_MB = 10 // bigger files are compressed in the browser before upload

// Reasons go inside the search text, so keep them free of the characters the search reads
const cleanWhy = (w) => String(w || '').replace(/[;=+]/g, ',').replace(/\d+\s*(km|kilo)/gi, '').replace(/\s+/g, ' ').trim().slice(0, 100)

async function analyzeUpload(a, country = DEFAULT_COUNTRY) {
  const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'analyze', url: a.url, kind: a.kind, country }) })
  const d = await res.json().catch(() => ({}))
  if (!res.ok && !d.error) d.error = `Could not read the file (HTTP ${res.status})`
  return d
}

function PortfolioBox({ client, attachment, onChange, disabled, area, km, searching, onStop, onPick, files = {}, kind = 'resume', onKind, country = DEFAULT_COUNTRY }) {
  const me = useMe()
  const fromFor = useFrom()
  const [analyzing, setAnalyzing] = useState(false)
  const [roleBusy, setRoleBusy] = useState(false)
  const [converting, setConverting] = useState(false)
  const target = countryOf(country)
  const targetFormat = CV_FORMATS.find((f) => f.id === cvFormatFor(country))
  // Rewrite the resume in the format employers in the chosen country expect. The new PDF becomes the attachment.
  async function convert() {
    if (!attachment?.url) return
    setConverting(true); setMsg('')
    try {
      const src = attachment.original || { url: attachment.url, name: attachment.name, path: attachment.path }
      const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'convert', url: src.url, name: src.name, country }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || d.error) throw new Error(d.error || `HTTP ${res.status}`)
      // fill any empty email boxes (name, phone, location) from what the converter read
      const an0 = attachment.analysis || {}
      const analysis = attachment.analysis && !an0.error
        ? { ...an0, person: an0.person || d.person || '', phone: an0.phone || d.phone || '', location: an0.location || d.location || '' }
        : attachment.analysis
      onChange({ ...attachment, analysis, url: d.url, name: d.name, path: d.path, original: src, converted: { code: d.code, country: d.country, format: d.format } })
      setMsg(`Converted to ${d.format}. This new PDF is now attached to the emails.`)
    } catch (e) { setMsg(`Convert failed: ${String(e?.message || 'try again').slice(0, 160)}`) }
    setConverting(false)
  }
  function useOriginal() {
    if (!attachment?.original) return
    const { original, converted, ...rest } = attachment
    onChange({ ...rest, url: original.url, name: original.name, path: original.path })
    setMsg('Back to your original resume.')
  }
  // whose CV: your own resume or one of the candidates (Settings > Candidates)
  const cands = useCandidates(!client?.is_demo && !me.own)
  const candList = cands?.candidates || []
  const selfKey = `kst-file-${client?.id}-resume-self`
  // My resumes: every resume you upload is kept here; pick one and its job titles, companies and letters follow it
  const libKey = `kst-resumes-${client?.id}`
  const [lib, setLib] = useState([])
  const [addNew, setAddNew] = useState(false)
  useEffect(() => { try { setLib(JSON.parse(localStorage.getItem(libKey) || '[]')) } catch { setLib([]) } }, [libKey])
  const saveLib = (list) => { setLib(list); try { localStorage.setItem(libKey, JSON.stringify(list)) } catch { /* ignore */ } }
  // keep the library in step with the resume in use (analysis, job title, converted copy)
  useEffect(() => {
    const a = attachment
    if (kind !== 'resume' || !a?.url || a.candidateId) return
    if (!a.libId) { onChange({ ...a, libId: `r${Date.now()}` }); return }
    setLib((cur) => {
      const next = cur.some((x) => x.libId === a.libId) ? cur.map((x) => (x.libId === a.libId ? a : x)) : [...cur, a]
      try { localStorage.setItem(libKey, JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [attachment, kind]) // eslint-disable-line react-hooks/exhaustive-deps
  function pickResume(id) {
    if (id === '__add') { setAddNew(true); inputRef.current?.click(); return }
    const a = lib.find((x) => x.libId === id)
    if (a) onChange(a)
  }
  function pickOwner(id) {
    setMsg('')
    if (!id) {
      let mine = null
      try { mine = JSON.parse(localStorage.getItem(selfKey) || 'null') } catch { /* ignore */ }
      onChange(mine?.url ? mine : null)
      return
    }
    const c = candList.find((x) => x.id === id)
    if (!c) return
    if (attachment && !attachment.candidateId) { try { localStorage.setItem(selfKey, JSON.stringify(attachment)) } catch { /* ignore */ } }
    const an = c.analysis ? { ...c.analysis, person: c.name } : null
    const a = { kind: 'resume', name: c.cv_name || 'CV', url: c.cv_url, candidateId: c.id, candidateName: c.name, candidateEmail: c.email, analysis: an }
    onChange(a)
    if (!an) analyze(a)
  }
  const [adding, setAdding] = useState('')
  const [per, setPer] = useState(PER_TYPE)
  async function analyze(a) {
    setAnalyzing(true); setMsg('')
    try {
      const r = await analyzeUpload(a.original ? { ...a, url: a.original.url } : a, country)
      if (r.error) { onChange({ ...a, analysis: { error: r.error, targets: [] } }) }
      else {
        const analysis = { niche: r.niche, summary: r.summary, how: r.how, targets: r.targets,
          person: a.candidateName || (a.kind === 'resume' || !me.own ? me.name : client.name), headline: r.headline, highlights: r.highlights || [],
          // own resume: name, mobile and location are always Kamran's; candidates keep what their resume says
          phone: a.candidateId ? (r.phone || '') : me.phone, location: a.candidateId ? (r.location || '') : me.location,
          cvStyle: r.cvStyle || '', cvType: r.cvType || '', fixes: r.fixes || [], forCountry: r.forCountry || country, roles: r.roles || [] }
        // no job title picked yet: start with the one at the top of the resume (its headline),
        // so the company types fit the resume instead of "Any"
        if (!a.role && analysis.roles.length) {
          const h = String(r.headline || '').toLowerCase()
          const pick = analysis.roles.find((x) => h.includes(String(x).toLowerCase())) || analysis.roles[0]
          if (pick) a = { ...a, role: pick }
        }
        // a job title picked before keeps its companies after a new analysis
        if (a.role) {
          analysis.allTargets = analysis.targets
          analysis.targets = targetsForRole(a.role, analysis.targets)
          try {
            const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'jobTargets', role: a.role, country }) })
            const d = await res.json().catch(() => ({}))
            if (d.targets?.length) analysis.targets = d.targets
          } catch { /* keep */ }
        }
        onChange({ ...a, analysis })
        if (a.candidateId) updateCandidate({ id: a.candidateId, analysis }).then(() => reloadCandidates()).catch(() => {})
      }
    } catch { onChange({ ...a, analysis: { error: 'Could not read the file. Try again.', targets: [] } }) }
    setAnalyzing(false)
  }
  // ATS conversion is optional now: it runs only when "Convert" is tapped (Kamran's choice, Dec 2026).
  // The resume is always analysed; the original file is what goes out unless he converts it.
  const convertedFor = useRef('')
  const AUTO_CONVERT = false
  useEffect(() => {
    if (!AUTO_CONVERT) return
    const a = attachment
    if (!a?.url || a.kind !== 'resume' || analyzing || converting || disabled) return
    if (!a.analysis || a.analysis.error || a.analysis.forCountry !== country) return
    if (a.converted?.code === country) return
    const key = `${(a.original || a).url}|${country}`
    if (convertedFor.current === key) return
    convertedFor.current = key
    convert()
  }, [country, attachment?.url, attachment?.analysis?.forCountry, attachment?.converted?.code, analyzing]) // eslint-disable-line react-hooks/exhaustive-deps
  // Country changed: analyse the resume again for that country, so the company types fit it
  const triedFor = useRef('')
  useEffect(() => {
    const a = attachment
    if (!a?.url || a.kind !== 'resume' || analyzing || disabled) return
    const done = a.analysis?.forCountry
    if (!done || done === country) return
    const key = `${a.url}|${country}`
    if (triedFor.current === key) return
    triedFor.current = key
    analyze(a)
  }, [country, attachment?.url, attachment?.analysis?.forCountry]) // eslint-disable-line react-hooks/exhaustive-deps
  const an = attachment?.analysis
  // older saved resumes: make sure your own resume always signs off with your fixed details
  useEffect(() => {
    if (attachment?.kind !== 'resume' || attachment.candidateId || !an || an.error) return
    if (an.person !== me.name || an.phone !== me.phone || an.location !== me.location)
      onChange({ ...attachment, analysis: { ...an, person: me.name, phone: me.phone, location: me.location } })
  }, [attachment?.url, an?.person, an?.phone, an?.location]) // eslint-disable-line react-hooks/exhaustive-deps
  const targets = an?.targets || []
  const setTargets = (list) => onChange({ ...attachment, analysis: { ...(an || {}), targets: list } })
  const cap = (t) => t[0].toUpperCase() + t.slice(1)
  // a company type typed by you, e.g. "car workshops" (letters only, up to 40)
  const [ownType, setOwnType] = useState('')
  const [ownMsg, setOwnMsg] = useState('')
  // your own types are remembered on this device and listed in the dropdown next time
  const ownKey = `kstech-own-types-${client?.id || 'me'}`
  const [savedTypes, setSavedTypes] = useState([])
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(ownKey) || '[]'); if (Array.isArray(v)) setSavedTypes(v.filter((x) => typeof x === 'string').slice(0, 50)) } catch { /* storage off */ }
  }, [ownKey])
  function rememberType(v) {
    if (BUYER_TYPES.includes(v) || savedTypes.includes(v)) return
    const next = [...savedTypes, v].sort().slice(0, 50)
    setSavedTypes(next)
    try { localStorage.setItem(ownKey, JSON.stringify(next)) } catch { /* storage off */ }
  }
  // custom types already in the list (added before saving existed) are saved too
  useEffect(() => {
    const own = targets.map((t) => t.type).filter((v) => v && !BUYER_TYPES.includes(v) && !savedTypes.includes(v))
    if (!own.length) return
    const next = [...new Set([...savedTypes, ...own])].sort().slice(0, 50)
    setSavedTypes(next)
    try { localStorage.setItem(ownKey, JSON.stringify(next)) } catch { /* storage off */ }
  }, [targets.map((t) => t.type).join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  function forgetType(v) {
    const next = savedTypes.filter((x) => x !== v)
    setSavedTypes(next)
    try { localStorage.setItem(ownKey, JSON.stringify(next)) } catch { /* storage off */ }
  }
  function addOwnType() {
    const v = ownType.toLowerCase().replace(/[^a-z\s&-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
    setOwnMsg('')
    if (v.replace(/[^a-z]/g, '').length < 3) { setOwnMsg('Type at least 3 letters (English), e.g. car workshops.'); return }
    if (targets.some((t) => t.type === v)) { setOwnMsg('That type is already added.'); return }
    if (targets.length >= MAX_TYPES) { setOwnMsg(`Up to ${MAX_TYPES} types. Remove one first.`); return }
    setTargets([...targets, { type: v, why: '' }])
    rememberType(v)
    setOwnType('')
  }
  function startSearch() {
    if (country !== DEFAULT_COUNTRY && !window.confirm(`This search is in ${countryOf(country).name} (around ${area}), not Oman. Search there?`)) return
    const types = targets.map((t) => `${t.type}=${cleanWhy(t.why) || (attachment.kind === 'resume' ? 'people with this experience' : 'these services')}`).join('; ')
    onPick(`find customers for my ${attachment.kind} near ${area} +${km} km per: ${per} types: ${types}`)
  }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [stage, setStage] = useState('') // Compressing... / Uploading...
  const [compressNote, setCompressNote] = useState('')
  const inputRef = useRef(null)
  function pickKind(k) { setMsg(''); onKind?.(k) }

  async function upload(file) {
    setMsg('')
    if (!file) return
    if (!/\.(pdf|docx?|jpe?g|png|webp)$/i.test(file.name)) { setMsg('Use a PDF, Word (DOC or DOCX) or photo (JPG, PNG) file.'); return }
    setBusy(true)
    try {
      // over the limit: compress it here first, then upload the smaller copy
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        const { shrinkToFit, sizeMb } = await import('@/lib/compressFile')
        const before = file.size
        setStage('Compressing...')
        try {
          file = await shrinkToFit(file, MAX_FILE_MB, (t) => setStage(t))
        } catch (e) {
          setStage(''); setMsg(String(e?.message || 'Could not compress this file.')); setBusy(false)
          if (inputRef.current) inputRef.current.value = ''
          return
        }
        setCompressNote(`Compressed from ${sizeMb(before)} MB to ${sizeMb(file.size)} MB`)
      } else setCompressNote('')
      setStage('Uploading...')
      const { createClient } = await import('@/lib/supabase/client')
      const supabase = createClient()
      const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80)
      const path = `${client.id}/${Date.now()}-${safe}`
      const { error } = await supabase.storage.from('portfolios').upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (error) throw error
      const { data } = supabase.storage.from('portfolios').getPublicUrl(path)
      const a = { kind, name: file.name, url: data.publicUrl, path,
        ...(kind === 'resume' ? { libId: addNew || !attachment?.libId || attachment?.candidateId ? `r${Date.now()}` : attachment.libId } : {}) }
      setAddNew(false)
      onChange(a)
      setBusy(false); setStage('')
      if (inputRef.current) inputRef.current.value = ''
      await analyze(a)
      return
    } catch (e) {
      setMsg(/bucket/i.test(String(e?.message)) ? 'File storage is not set up yet. Run the portfolios SQL in Supabase once, then try again.' : `Upload failed: ${String(e?.message || 'try again').slice(0, 120)}`)
    }
    setBusy(false); setStage('')
    if (inputRef.current) inputRef.current.value = ''
  }

  async function remove() {
    try {
      const { createClient } = await import('@/lib/supabase/client')
      if (attachment?.path && !attachment.candidateId) await createClient().storage.from('portfolios').remove([attachment.path])
    } catch { /* the link is dropped anyway */ }
    if (kind === 'resume' && attachment?.libId && !attachment.candidateId) {
      const rest = lib.filter((x) => x.libId !== attachment.libId)
      saveLib(rest)
      if (rest.length) { onChange(rest[rest.length - 1]); setMsg('Removed. Switched to your other resume.'); return }
    }
    onChange(null)
    setMsg('Removed. Searches go back to normal leads.')
  }

  const who = kind === 'resume' ? 'a named person or a manager (HR manager, general manager, principal, IT manager); never info@, careers@ or hr@ inboxes' : 'the general manager or administrator (not HR)'
  return (
    <div className="search-help portfolio-box">
      <span className="sub"><strong>Portfolio</strong>: your resume and your company profile, kept separately. Pick which one to send with this search.</span>
      <div className="file-slots" role="radiogroup" aria-label="What are you sending?">
        {[['resume', 'Resume / CV'], ['portfolio', 'Company profile']].map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={disabled || busy}
            className={kind === k ? 'file-slot file-slot-on' : 'file-slot'} onClick={() => pickKind(k)}>
            <strong>{label}</strong>
            <span className="sub">{files[k]?.name ? `📎 ${files[k].name}` : 'Not uploaded yet'}</span>
          </button>
        ))}
      </div>
      <p className="sub">The agent looks for {who} at each company it finds.</p>
      {kind === 'resume' && candList.length > 0 && (
        <label className="sub" style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxWidth: '32rem' }}>
          <strong>Whose CV?</strong>
          <select value={attachment?.candidateId || ''} disabled={disabled} onChange={(e) => pickOwner(e.target.value)}>
            <option value="">My own resume</option>
            {candList.map((c) => <option key={c.id} value={c.id}>{c.name}{c.job_title ? ` (${c.job_title})` : ''}</option>)}
          </select>
        </label>
      )}
      {kind === 'resume' && !attachment?.candidateId && (lib.length > 0 || attachment) && (
        <label className="sub" style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxWidth: '32rem' }}>
          <strong>Which resume? ({lib.length})</strong>
          <select value={attachment?.libId || ''} disabled={disabled || busy} onChange={(e) => pickResume(e.target.value)}>
            {!attachment?.libId && <option value="">Pick a resume</option>}
            {lib.map((r, i) => <option key={r.libId} value={r.libId}>{`Resume ${i + 1}: ${r.analysis?.niche || 'not analyzed yet'}`}{r.analysis?.headline ? ` (${r.analysis.headline.slice(0, 50)})` : ` (${r.name})`}</option>)}
            <option value="__add">+ Upload another resume...</option>
          </select>
          <span>Each resume keeps its own job titles. The companies and every cover letter follow the resume and job title you pick.</span>
        </label>
      )}
      <p className="sub">Emails go from <strong>{attachment?.candidateEmail || fromFor(kind)}</strong> ({attachment?.candidateId ? `${attachment.candidateName}'s own Gmail` : kind === 'resume' ? 'personal' : 'company'} email).</p>
      {attachment ? (
        <div className="file-row">
          <a className="file-name" href={attachment.url} target="_blank" rel="noreferrer">📎 {attachment.name}</a>
          <div className="file-actions">
{!attachment.candidateId && (
            <button type="button" className="btn btn-quiet btn-sm" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>
              {busy ? (stage || 'Uploading...') : 'Replace'}
            </button>
            )}
            <button type="button" className="btn btn-danger btn-sm" disabled={disabled || busy} onClick={remove}>Remove</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-quiet" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>
          {busy ? (stage || 'Uploading...') : `Upload ${kind === 'resume' ? 'resume' : 'company profile'} (PDF, Word or photo)`}
        </button>
      )}
      <input ref={inputRef} type="file" accept={FILE_TYPES} hidden onChange={(e) => upload(e.target.files?.[0])} />
      {busy && stage && <p className="file-status file-status-busy">⏳ {stage}</p>}
      {!busy && compressNote && <p className="file-status">✓ {compressNote}</p>}
      {attachment && analyzing && <p className="file-status file-status-busy">⏳ Analyzing... reading your {attachment.kind === 'resume' ? 'resume' : 'portfolio'} and choosing the right companies</p>}
      {attachment && !analyzing && an && !an.error && <p className="file-status file-status-done">✓ Analyzed</p>}
      {attachment?.kind === 'resume' && !analyzing && an && !an.error && (
        <div className="file-analysis">
          <p><strong>Resume check</strong></p>
          {(an.cvStyle || an.cvType) && <p>This resume is: <strong>{[an.cvStyle && `${an.cvStyle} style`, an.cvType].filter(Boolean).join(', ')}</strong></p>}
          <p>Needed for {target.name}: <strong>{targetFormat?.label || 'Universal ATS'}</strong></p>
          {targetFormat?.note && <p className="sub">{targetFormat.note}</p>}
          {an.forCountry === country && an.fixes?.length > 0 && (
            <ul className="sub">{an.fixes.map((f) => <li key={f}>{f}</li>)}</ul>
          )}
          {an.forCountry && an.forCountry !== country && <p className="sub">Updating for {target.name}...</p>}
          {attachment.converted && <p className="file-status file-status-done">✓ Converted to {attachment.converted.format} ({attachment.name})</p>}
          {converting
            ? <p className="file-status file-status-busy">⏳ Converting to {targetFormat?.label || 'ATS'} format...</p>
            : <div className="agent-actions">
                {attachment.converted?.code !== country && (
                  <button type="button" className="btn btn-quiet" disabled={disabled} onClick={convert}>Convert to {target.name} ATS format (optional)</button>
                )}
                {attachment.original && <button type="button" className="link-btn small" disabled={disabled} onClick={useOriginal}>Use my original resume</button>}
                {attachment.converted && <a className="link-btn small" href={attachment.url} target="_blank" rel="noreferrer">Open converted PDF</a>}
              </div>}
        </div>
      )}
      {attachment && !analyzing && !an && (
        <button type="button" className="btn btn-quiet" disabled={disabled} onClick={() => analyze(attachment)}>
          Analyze my {attachment.kind === 'resume' ? 'resume' : 'portfolio'}
        </button>
      )}
      {attachment && !analyzing && an && (
        <div className="file-analysis">
          {an.error
            ? <p className="error">{an.error}</p>
            : <>
                {attachment.kind === 'portfolio' ? (() => {
                  const table = an.niche === 'IT and CCTV' ? IT_SERVICES : Object.fromEntries(Object.entries(AUDIENCES).map(([k, v]) => [k, v.map(([t, w]) => [t, w])]))
                  const options = Object.keys(table)
                  const picked = an.services?.length ? an.services : (an.niche === 'IT and CCTV' && !me.own ? ['IT support and AMC', 'Networking and Wi-Fi', 'CCTV and security'] : [an.niche].filter((x) => options.includes(x)))
                  const toggle = (sv) => {
                    const next = picked.includes(sv) ? picked.filter((x) => x !== sv) : [...picked, sv]
                    if (!next.length) return
                    onChange({ ...attachment, analysis: { ...an, services: next, targets: mergeTargets(next, table) } })
                  }
                  return (
                    <div className="buyer-types">
                      <p><strong>What you offer</strong> <span className="sub">(tick all that apply)</span></p>
                      <div className="chips">
                        {options.map((sv) => (
                          <button key={sv} type="button" disabled={disabled} aria-pressed={picked.includes(sv)}
                            className={picked.includes(sv) ? 'chip chip-on' : 'chip'} onClick={() => toggle(sv)}>
                            {picked.includes(sv) ? '✓ ' : '+ '}{cap(sv)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })() : <p><strong>Niche: {an.niche}</strong></p>}
                {an.summary && <p className="sub">{an.summary}</p>}
                {attachment.kind === 'resume' && (() => {
                  // job titles read from the resume; picking one sets the companies and the position in every letter
                  // job titles from the resume; if none were read, the usual titles for this field (and any you type)
                  const DEFAULT_ROLES = me.own ? [] : ['IT Support Specialist', 'IT Operations Manager', 'Network Engineer', 'Network Administrator', 'System Administrator', 'IT Infrastructure Specialist', 'Business Analyst', 'Project Manager', 'Program Manager', 'IT Trainer', 'AI Engineer', 'AI Developer', 'AI-Assisted Developer', 'RAG / LLM Application Developer', 'Web Application Developer']
                  const roles = [...new Set([...(an.roles?.length ? an.roles : DEFAULT_ROLES), ...(attachment.role ? [attachment.role] : [])])]
                  const pickRole = async (r) => {
                    const base = an.allTargets || targets
                    // quick first guess, then the AI picks the company types that hire this job most (any type)
                    const first = { ...attachment, role: r, analysis: { ...an, allTargets: base, targets: r ? targetsForRole(r, base) : base } }
                    onChange(first)
                    if (!r) return
                    setRoleBusy(true)
                    try {
                      const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'jobTargets', role: r, country }) })
                      const d = await res.json().catch(() => ({}))
                      if (d.targets?.length) onChange({ ...first, analysis: { ...first.analysis, targets: d.targets } })
                    } catch { /* keep the first guess */ }
                    setRoleBusy(false)
                  }
                  return (
                    <label className="audience-pick">
                      <span><strong>Job title to apply for</strong></span>
                      <select value={attachment.role || ''} disabled={disabled} onChange={(e) => {
                        const v = e.target.value
                        if (v === '__own') { const t = (window.prompt('Type the job title (e.g. IT Project Coordinator)') || '').replace(/[^A-Za-z /&-]/g, '').trim().slice(0, 60); if (t) pickRole(t); return }
                        pickRole(v)
                      }} aria-label="Job title to apply for">
                        <option value="">Any (all my job titles)</option>
                        {roles.map((r) => <option key={r} value={r}>{r}</option>)}
                        <option value="__own">+ Type another job title...</option>
                      </select>
                      {roleBusy && <span className="sub">⏳ Finding which companies hire a {attachment.role}...</span>}
                      {attachment.role && !roleBusy && <span className="sub">Every email will apply for the position of {attachment.role}. The companies below are the types that hire this job most, any kind of company.</span>}
                    </label>
                  )
                })()}
                {(an.person || an.headline) && <p className="sub">{attachment.kind === 'resume' ? 'Candidate' : 'Company'}: <strong>{an.person || 'name not found, type it below'}</strong>{an.headline ? `, ${an.headline}` : ''}</p>}
                {an.highlights?.length > 0 && (
                  <>
                    <p className="sub">Points each email will mention:</p>
                    <ul className="highlight-list">{an.highlights.map((h) => <li key={h} className="sub">{h}</li>)}</ul>
                  </>
                )}
                <p className="sub">{attachment.kind === 'resume' ? 'Companies that could hire you' : 'Companies that could buy from you'} (checked by {an.how === 'AI' ? 'AI' : 'keywords'}). Remove or add before searching:</p>
              </>}
          {targets.length > 0 && (
            <ul className="target-list">
              {targets.map((t) => (
                <li key={t.type}>
                  <span className="chip chip-on">{cap(t.type)}
                    <button type="button" className="chip-x" disabled={disabled || targets.length <= 1} aria-label={`Remove ${t.type}`}
                      onClick={() => setTargets(targets.filter((x) => x.type !== t.type))}>×</button>
                  </span>
                  <span className="sub"> {t.why}</span>
                </li>
              ))}
            </ul>
          )}
          {targets.length < MAX_TYPES && (
            <>
              <select value={adding} disabled={disabled} aria-label="Add a type of company"
                onChange={(e) => { const v = e.target.value; if (v) setTargets([...targets, { type: v, why: '' }]); setAdding('') }}>
                <option value="">+ Add a type of company...</option>
                {savedTypes.length > 0 && (
                  <optgroup label="Your own types">
                    {[...savedTypes].sort((a, b) => a.localeCompare(b)).map((b) => { const on = targets.some((t) => t.type === b); return <option key={`own-${b}`} value={b} disabled={on}>{cap(b)}{on ? ' (added)' : ''}</option> })}
                  </optgroup>
                )}
                <optgroup label="All types">
                  {[...BUYER_TYPES].sort((a, b) => a.localeCompare(b)).map((b) => { const on = targets.some((t) => t.type === b); return <option key={b} value={b} disabled={on}>{cap(b)}{on ? ' (added)' : ''}</option> })}
                </optgroup>
              </select>
              <div className="inline-fields own-type">
                <input value={ownType} disabled={disabled} maxLength={40} placeholder="Or type your own, e.g. car workshops"
                  aria-label="Type your own company type" onChange={(e) => setOwnType(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOwnType() } }} />
                <button type="button" className="btn btn-quiet" disabled={disabled || !ownType.trim()} onClick={addOwnType}>Add</button>
              </div>
              {ownMsg && <p className="error">{ownMsg}</p>}
              {savedTypes.length > 0 && (
                <details className="own-saved">
                  <summary className="sub">Your saved types ({savedTypes.length})</summary>
                  <span className="tags">{savedTypes.map((b) => (
                    <span key={b} className="tag">{cap(b)}{' '}
                      <button type="button" className="chip-x" disabled={disabled} aria-label={`Remove ${b} from your saved types`} onClick={() => forgetType(b)}>×</button>
                    </span>
                  ))}</span>
                </details>
              )}
            </>
          )}
          {targets.length > 0 && (
            <>
              <label className="audience-pick">
                <span className="sub">Companies per type ({targets.length * per} in total)</span>
                <select value={per} disabled={disabled} onChange={(e) => setPer(Number(e.target.value))} aria-label="Companies per type">
                  {PER_TYPE_OPTIONS.map((n) => <option key={n} value={n}>{n} per type</option>)}
                </select>
              </label>
              <div className="search-buttons">
                <button type="button" className="btn btn-brass" disabled={disabled} onClick={startSearch}>
                  {searching ? 'Searching...' : `Find these companies near ${area}, ${countryOf(country).name}`}
                </button>
                {searching && <button type="button" className="btn btn-stop" onClick={onStop}>Stop search</button>}
              </div>
              <p className="sub">Nothing is sent yet. You save the companies you want, then approve each email.</p>
            </>
          )}
          <button type="button" className="link-btn small" disabled={disabled} onClick={() => analyze(attachment)}>Analyze again</button>
        </div>
      )}
      {attachment && an && !an.error && !(attachment.kind === 'resume' && !attachment.candidateId) && (
        <label className="audience-pick">
          <span className="sub">{attachment.kind === 'resume' ? 'Name used in the emails' : 'Company name used in the emails'}</span>
          <input defaultValue={(attachment.kind === 'resume' && !attachment.candidateId ? me.name : an.person) || ''} key={`${attachment.url}-${an.person || ''}`} disabled={disabled} maxLength={80}
            placeholder={attachment.kind === 'resume' ? 'Full name as on the resume' : 'Company name'}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== (an.person || '')) onChange({ ...attachment, analysis: { ...an, person: v } }) }} />
        </label>
      )}
      {attachment?.kind === 'resume' && an && !an.error && (
        <>
          <label className="audience-pick">
            <span className="sub">How you introduce yourself ("I am ...")</span>
            <input defaultValue={an.headline || ''} key={`${attachment.url}-hd-${an.headline || ''}`} disabled={disabled} maxLength={120}
              placeholder={me.own ? 'e.g. accountant with 8 years of experience' : 'e.g. IT Operations professional with 17 years of experience at UTAS Muscat'}
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (an.headline || '')) onChange({ ...attachment, analysis: { ...an, headline: v } }) }} />
          </label>
          {attachment.candidateId ? (
            <>
          <label className="audience-pick">
            <span className="sub">Mobile number (under Best regards)</span>
            <input defaultValue={an.phone || ''} key={`${attachment.url}-ph-${an.phone || ''}`} disabled={disabled} maxLength={30}
              placeholder="e.g. +968 9731 2049" inputMode="tel"
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (an.phone || '')) onChange({ ...attachment, analysis: { ...an, phone: v } }) }} />
          </label>
          <label className="audience-pick">
            <span className="sub">Location (under Best regards)</span>
            <input defaultValue={an.location || ''} key={`${attachment.url}-loc-${an.location || ''}`} disabled={disabled} maxLength={80}
              placeholder="e.g. Al Khuwair, Muscat, Oman"
              onBlur={(e) => { const v = e.target.value.trim(); if (v !== (an.location || '')) onChange({ ...attachment, analysis: { ...an, location: v } }) }} />
          </label>
            </>
          ) : (
            <p className="sub">Signed off as: <strong>{me.name}</strong>, {[me.phone, me.location].filter(Boolean).join(', ')}{me.own ? ' (change it in Settings > My profile)' : ''}</p>
          )}
          <p className="sub">Each resume email is a cover letter ending with: Best regards, full name, mobile number and location.</p>
        </>
      )}
      {attachment?.kind === 'portfolio' && <p className="sub">Portfolio emails go only to micro and small companies (1 to 50 staff). Medium and large ones (banks, universities, oil and gas, big chains) are left out. Resume emails go to all sizes.</p>}
      {attachment && <p className="sub">The file is attached to each email. After you approve, tap Send now and it goes from your Gmail by itself.</p>}
      {msg && <p className={/fail|not set up|bigger|Use a/.test(msg) ? 'error' : 'ok'} role="status">{msg}</p>}
    </div>
  )
}

// Admin: one dropdown. Pick your client's niche, the agent finds the businesses that buy from it.
const AUDIENCE_NAMES = Object.keys(AUDIENCES)

function SearchHelp({ area, km, disabled, onPick, audiences, niche, searching, onStop, clientId }) {
  // several niches can be ticked; their buyer types are merged (up to MAX_TYPES)
  const first = audiences.includes(niche) ? [niche] : []
  const [picks, setPicks] = useState(first)
  const pick = picks[0] || ''
  const presetFor = (list) => mergeTargets(list, AUDIENCES).map((t) => t.type)
  const [types, setTypes] = useState(presetFor(first))
  const [adding, setAdding] = useState('')
  const [per, setPer] = useState(PER_TYPE)
  const [forgetMsg, setForgetMsg] = useState('')
  const [forgetAsk, setForgetAsk] = useState(false)
  useEffect(() => { const n = audiences.includes(niche) ? [niche] : []; setPicks(n); setTypes(presetFor(n)) }, [niche, audiences])
  const changed = picks.length > 1 || (pick && types.join('|') !== presetFor(picks).join('|'))
  // each type carries its reason from the niche it came from
  const whyFor = (t) => { const m = mergeTargets(picks, AUDIENCES).find((x) => x.type === t); return m ? `${t}=${String(m.why).replace(/[;=]/g, ',')}` : t }
  const q = (what) => `find customers for ${what} near ${area} +${km} km per: ${per}${changed ? ` types: ${types.map(whyFor).join('; ')}` : ''}`
  const cap = (t) => t[0].toUpperCase() + t.slice(1)
  const togglePick = (a) => {
    const next = picks.includes(a) ? picks.filter((x) => x !== a) : [...picks, a]
    setPicks(next); setTypes(presetFor(next))
  }
  return (
    <div className="search-help">
      <div className="audience-pick">
        <span className="sub">Find customers for (tick one or more)</span>
        <div className="chips">
          {audiences.map((a) => (
            <button key={a} type="button" disabled={disabled} aria-pressed={picks.includes(a)}
              className={picks.includes(a) ? 'chip chip-on' : 'chip'} onClick={() => togglePick(a)}>
              {picks.includes(a) ? '✓ ' : '+ '}{cap(a)}
            </button>
          ))}
        </div>
      </div>
      {pick && (
        <div className="buyer-types" aria-label="Target audience">
          <span className="sub">Target audience ({types.length} of {MAX_TYPES})</span>
          <div className="chips">
            {types.map((t) => (
              <span key={t} className="chip chip-on">
                {cap(t)}
                <button type="button" className="chip-x" disabled={disabled || types.length <= 1} aria-label={`Remove ${t}`}
                  onClick={() => setTypes(types.filter((x) => x !== t))}>×</button>
              </span>
            ))}
          </div>
          {types.length < MAX_TYPES ? (
            <select value={adding} disabled={disabled} aria-label="Add a target audience"
              onChange={(e) => { const v = e.target.value; if (v) setTypes([...types, v]); setAdding('') }}>
              <option value="">+ Add a target audience...</option>
              {[...BUYER_TYPES].sort((a, b) => a.localeCompare(b)).filter((b) => !types.includes(b) && !picks.includes(b)).map((b) => <option key={b} value={b}>{cap(b)}</option>)}
            </select>
          ) : (
            <span className="sub">Maximum is {MAX_TYPES}. Remove one (×) to add another.</span>
          )}
          {changed && <button type="button" className="link-btn small" disabled={disabled} onClick={() => setTypes(presetFor(picks))}>Back to the default list</button>}
        </div>
      )}
      {pick && (
        <label className="audience-pick">
          <span className="sub">Leads per audience ({types.length * per} leads in total)</span>
          <select value={per} disabled={disabled} onChange={(e) => setPer(Number(e.target.value))} aria-label="Leads per audience">
            {PER_TYPE_OPTIONS.map((n) => <option key={n} value={n}>{n} per audience{n === PER_TYPE ? ' (best value)' : ''}</option>)}
          </select>
        </label>
      )}
      <div className="search-buttons">
        <button type="button" className="btn btn-brass" disabled={disabled || !pick || !types.length} onClick={() => onPick(q(pick))}>
          {searching ? 'Searching...' : 'Start search'}
        </button>
        {searching && <button type="button" className="btn btn-stop" onClick={onStop}>Stop search</button>}
      </div>
      <p className="sub">
        Every search brings new businesses: ones already shown, checked or saved are skipped.{' '}
        {!forgetAsk
          ? <button type="button" className="link-btn small" disabled={disabled} onClick={() => setForgetAsk(true)}>Start fresh</button>
          : <>
              <button type="button" className="link-btn small" disabled={disabled} onClick={async () => {
                const r = await forgetSeen({ clientId }); setForgetAsk(false)
                setForgetMsg(r?.error || `Done. ${r?.count ?? 0} searched businesses forgotten (saved leads are still skipped).`)
              }}>Yes, forget searched businesses</button>{' '}
              <button type="button" className="link-btn small" onClick={() => setForgetAsk(false)}>Cancel</button>
            </>}
        {forgetMsg && <span className="ok"> {forgetMsg}</span>}
      </p>
      <p className="sub">The agent finds the best {per} businesses with a proper email for each target audience, within {km} km of {area} (wider if needed), and gives each lead its reason.</p>
    </div>
  )
}

// Admin: delete every lead in this service tab, with its messages and follow-ups
function ClearLeads({ clientId, service, count, label }) {
  const [asking, setAsking] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  if (!asking) return <button className="btn btn-plain" onClick={() => setAsking(true)}>Clear all leads</button>
  return (
    <span className="clear-confirm" role="alert">
      <span className="error">Delete leads and their messages? This cannot be undone.</span>
      <button className="btn btn-danger" disabled={pending}
        onClick={() => startTransition(async () => {
          const res = await clearLeads({ clientId, service })
          if (res?.error) setError(res.error); else setAsking(false)
        })}>
        {pending ? 'Deleting...' : `Delete ${count} ${label.toLowerCase()} leads`}
      </button>
      <button className="btn btn-danger" disabled={pending}
        onClick={() => startTransition(async () => {
          const res = await clearLeads({ clientId, service: 'all' })
          if (res?.error) setError(res.error); else setAsking(false)
        })}>
        {pending ? 'Deleting...' : 'Delete all leads (every service)'}
      </button>
      <button className="btn btn-plain" disabled={pending} onClick={() => setAsking(false)}>Cancel</button>
      {error && <span className="error">{error}</span>}
    </span>
  )
}

// One report per search: how many leads, messages sent, replies, no reply. Downloadable PDF with charts.
// One report for every lead (not per search): what happened to each email, with full contact details
function leadEmailResult(l, outs) {
  const mine = (outs || []).filter((o) => o.channel === 'email')
  const sent = mine.filter((o) => o.sent_at).sort((a, b) => (b.sent_at || '').localeCompare(a.sent_at || ''))[0]
  if (mine.some((o) => o.status === 'replied') || ['replied', 'meeting', 'won'].includes(l.status)) return { group: 'replied', status: 'Replied', sent }
  if (/Email bounced/i.test(l.notes || '')) return { group: 'bounced', status: 'Bounced (email not working)', sent }
  if (sent) return { group: 'delivered', status: 'Delivered', sent }
  if (l.do_not_contact) return { group: 'other', status: 'Do not contact' }
  if (l.status === 'skipped' || mine.some((o) => o.status === 'rejected') && !mine.some((o) => ['draft', 'approved'].includes(o.status))) return { group: 'other', status: 'Rejected' }
  if (mine.some((o) => o.status === 'approved')) return { group: 'pending', status: 'Approved, not sent yet' }
  if (mine.some((o) => o.status === 'draft')) return { group: 'pending', status: 'Waiting for approval' }
  if (!l.email) return { group: 'noemail', status: 'No email found' }
  return { group: 'pending', status: 'Not emailed yet' }
}
// What was sent to a lead: Resume (job application) or Portfolio (company email), both if both
function sentKind(outs) {
  const list = (outs || []).filter((o) => o.status !== 'rejected')
  const k = []
  if (list.some((o) => isResumeMsg(o))) k.push('Resume')
  if (list.some((o) => !isResumeMsg(o))) k.push('Portfolio')
  return k.join(', ')
}
// Grand search: every search from day one, by date. Only emails that were sent and reached the company
// (bounced ones left out). Tick dates or searches, then open them as one PDF.
function GrandSearch({ leads, outreach, clientName }) {
  const leadById = useMemo(() => Object.fromEntries(leads.map((l) => [l.id, l])), [leads])
  const days = useMemo(() => {
    const searches = {}
    for (const o of outreach) {
      if (o.channel !== 'email' || !(o.sent_at || ['sent', 'replied', 'no_reply'].includes(o.status))) continue
      const l = leadById[o.lead_id]
      if (!l || /Email bounced/i.test(l.notes || '')) continue
      const at = l.created_at || o.sent_at
      const dayKey = String(at).slice(0, 10)
      const key = l.search_run_id || l.search_label || `day-${dayKey}`
      const s = (searches[key] ||= { key, day: dayKey, at, label: l.search_label ? String(l.search_label).replace(/^[^:]{2,40}:\s*/, '') : 'Earlier search (before searches were named)', country: searchCountry(l), rows: [] })
      if (at < s.at) s.at = at
      if (s.rows.some((r) => r.leadId === l.id)) continue
      s.rows.push({ leadId: l.id, name: l.business_name, email: l.email, kind: isResumeMsg(o) ? 'Resume' : 'Portfolio', sent: o.sent_at ? fmtDate(o.sent_at) : '' })
    }
    const byDay = {}
    for (const s of Object.values(searches)) (byDay[s.day] ||= { day: s.day, searches: [] }).searches.push(s)
    const list = Object.values(byDay).sort((a, b) => b.day.localeCompare(a.day))
    list.forEach((d) => d.searches.sort((a, b) => String(a.at).localeCompare(String(b.at))))
    return list
  }, [outreach, leadById])
  const [open, setOpen] = useState(true)
  const [openDay, setOpenDay] = useState({})
  const [openSearch, setOpenSearch] = useState({})
  const [picked, setPicked] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const all = days.flatMap((d) => d.searches)
  const total = all.reduce((n, s) => n + s.rows.length, 0)
  const pickedList = all.filter((s) => picked[s.key])
  const pickedCount = pickedList.reduce((n, s) => n + s.rows.length, 0)
  const dayOn = (d) => d.searches.every((s) => picked[s.key])
  const toggleDay = (d) => { const on = !dayOn(d); setPicked((p) => { const n = { ...p }; d.searches.forEach((s) => { n[s.key] = on }); return n }) }
  const allOn = all.length > 0 && all.every((s) => picked[s.key])
  const toggleAll = () => { const on = !allOn; setPicked(Object.fromEntries(all.map((s) => [s.key, on]))) }
  const dateLabel = (k) => new Date(`${k}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  async function pdf() {
    setBusy(true); setError('')
    try {
      const rows = pickedList.flatMap((s) => s.rows.map((r) => ({ ...r, search: `${s.country}: ${s.label}`, searchDate: dateLabel(s.day), searchKey: s.key })))
      const { downloadDelivered } = await import('@/lib/searchReport')
      const label = allOn ? 'All searches from day one' : `${pickedList.length} search${pickedList.length === 1 ? '' : 'es'} selected`
      await downloadDelivered({ rows, clientName, label })
    } catch { setError('Could not create the PDF. Try again.') }
    setBusy(false)
  }
  if (!all.length) return null
  return (
    <section className="panel search-reports" aria-label="Grand search">
      <button type="button" className="search-group-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="search-group-title">{open ? '▾' : '▸'} Grand search <span className="count">{total}</span></span>
        <span className="sub">{total} emails delivered from {all.length} searches on {days.length} days, since {dateLabel(days[days.length - 1].day)}. Bounced emails are left out.</span>
      </button>
      {open && (
        <>
          <div className="search-group-actions">
            <label className="mb-check"><input type="checkbox" checked={allOn} onChange={toggleAll} /> <span>Select all</span></label>
            <button type="button" className="btn btn-primary" disabled={busy || !pickedCount} onClick={pdf}>
              {busy ? 'Creating PDF...' : pickedCount ? `Open PDF (${pickedCount} emails)` : 'Tick searches to open the PDF'}
            </button>
          </div>
          {error && <p className="error">{error}</p>}
          {days.map((d) => {
            const n = d.searches.reduce((x, s) => x + s.rows.length, 0)
            return (
              <div key={d.day} className="search-group">
                <div className="grand-row">
                  <input type="checkbox" checked={dayOn(d)} onChange={() => toggleDay(d)} aria-label={`Select ${dateLabel(d.day)}`} />
                  <button type="button" className="search-group-head" onClick={() => setOpenDay((m) => ({ ...m, [d.day]: !m[d.day] }))}>
                    <span className="search-group-title">{openDay[d.day] ? '▾' : '▸'} {dateLabel(d.day)}</span>
                    <span className="sub">{d.searches.length} search{d.searches.length === 1 ? '' : 'es'}, {n} emails delivered</span>
                  </button>
                </div>
                {openDay[d.day] && d.searches.map((s, i) => (
                  <div key={s.key} className="grand-search">
                    <div className="grand-row">
                      <input type="checkbox" checked={Boolean(picked[s.key])} onChange={() => setPicked((p) => ({ ...p, [s.key]: !p[s.key] }))} aria-label={`Select search ${i + 1}`} />
                      <button type="button" className="search-group-head" onClick={() => setOpenSearch((m) => ({ ...m, [s.key]: !m[s.key] }))}>
                        <span><strong>{openSearch[s.key] ? '▾' : '▸'} Search {i + 1}: {s.country}</strong> <span className="count">{s.rows.length}</span></span>
                        <span className="sub">{fmtDateTime(s.at)} · {s.label}</span>
                      </button>
                    </div>
                    {openSearch[s.key] && (
                      <ul className="highlight-list">
                        {s.rows.map((r) => <li key={r.leadId} className="sub">{r.name} · {r.email} · {r.kind}{r.sent ? ` · sent ${r.sent}` : ''}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )
          })}
        </>
      )}
    </section>
  )
}

function AllLeadsReport({ leads, outreach, clientName }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const byLead = {}
  for (const o of outreach) (byLead[o.lead_id] ||= []).push(o)
  const results = leads.map((l) => ({ l, r: leadEmailResult(l, byLead[l.id]) }))
  const count = (g) => results.filter((x) => x.r.group === g).length
  const waOf = (l) => { const d = String(l.whatsapp || l.phone || '').split(/[;,/]/)[0].replace(/\D/g, '').replace(/^00/, ''); const n = d.length === 8 ? '968' + d : d; return /^968[79]\d{7}$/.test(n) ? '+' + n : '' }
  async function pdf() {
    setBusy(true); setError('')
    try {
      const { downloadAllLeads } = await import('@/lib/searchReport')
      const order = { replied: 0, delivered: 1, bounced: 2, pending: 3, noemail: 4, other: 5 }
      const rows = [...results].sort((a, b) => order[a.r.group] - order[b.r.group]).map(({ l, r }) => ({
        name: l.business_name, group: r.group, status: r.status, sent: r.sent ? fmtDate(r.sent.sent_at) : '', kind: sentKind(byLead[l.id]),
        area: l.area, phone: l.phone, whatsapp: waOf(l), email: l.email,
        map: l.google_maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.business_name} ${l.area || 'Muscat Oman'}`)}`,
      }))
      await downloadAllLeads({ rows, clientName, label: `${leads.length} leads` })
    } catch { setError('Could not create the PDF. Try again.') }
    setBusy(false)
  }
  return (
    <section className="panel report-card" aria-label="All leads report">
      <span className="report-kicker">All leads</span>
      <h2>{leads.length} leads</h2>
      <p className="muted small">Every lead in one report: {count('delivered')} delivered, {count('replied')} replied, {count('bounced')} bounced, {count('pending')} not sent yet, {count('noemail')} with no email. With address, phone, WhatsApp, email and a map link.</p>
      <button className="btn btn-quiet" disabled={busy || !leads.length} onClick={pdf}>{busy ? 'Creating PDF...' : 'Download all leads (PDF)'}</button>
      {error && <p className="error">{error}</p>}
    </section>
  )
}

function SearchReports({ leads, outreach, clientName, showEmpty = false }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const groups = useMemo(() => {
    const g = {}
    for (const l of leads) {
      if (!l.search_label) continue
      const key = l.search_run_id || l.search_label
      ;(g[key] ||= { key, label: l.search_label, leads: [], at: l.created_at }).leads.push(l)
      if (l.created_at < g[key].at) g[key].at = l.created_at
    }
    return Object.values(g).sort((a, b) => String(b.at).localeCompare(String(a.at)))
  }, [leads])
  if (!groups.length) {
    if (!showEmpty) return null
    return (
      <section className="panel search-reports" aria-label="Search reports">
        <div className="panel-head"><h2>Search reports</h2></div>
        <p className="empty">No search reports yet. Save leads from a search and a report for that search appears here.</p>
      </section>
    )
  }
  const stats = (gr) => {
    const ids = new Set(gr.leads.map((l) => l.id))
    const m = outreach.filter((o) => ids.has(o.lead_id))
    const sent = m.filter((o) => o.sent_at || ['sent', 'replied', 'no_reply'].includes(o.status)).length
    const replied = m.filter((o) => o.status === 'replied').length
    return { sent, replied, noReply: sent - replied }
  }
  async function download(gr) {
    setBusy(gr.key)
    setError('')
    try {
      const { downloadSearchReport } = await import('@/lib/searchReport')
      await downloadSearchReport({ clientName, label: gr.label, leads: gr.leads, outreach, kindOf: (list) => sentKind(list) })
    } catch { setError('Could not create the PDF. Try again.') }
    setBusy('')
  }
  return (
    <section className="panel search-reports" aria-label="Search reports">
      <div className="panel-head"><h2>Search reports <span className="count">{groups.length}</span></h2></div>
      <p className="muted small">One report for each search: leads saved, messages sent, replies and no replies, with charts.</p>
      <ul className="report-list">
        {groups.slice(0, 20).map((gr) => {
          const st = stats(gr)
          return (
            <li key={gr.key} className="report-row">
              <div className="live-main">
                <span className="biz">{gr.label}</span>
                <span className="sub">{fmtDate(gr.at)}: {gr.leads.length} leads, {st.sent} sent, {st.replied} replied, {st.noReply} no reply</span>
              </div>
              <button className="btn btn-quiet" disabled={busy === gr.key} onClick={() => download(gr)}>
                {busy === gr.key ? 'Creating PDF...' : 'Report (PDF)'}
              </button>
            </li>
          )
        })}
      </ul>
      {error && <p className="error">{error}</p>}
    </section>
  )
}

function ServiceTabs({ services, current, counts, onPick }) {
  return (
    <nav className="svc-tabs" aria-label="Service">
      {services.map((s) => (
        <button key={s} type="button" className={s === current ? 'svc-tab svc-on' : 'svc-tab'}
          aria-pressed={s === current} onClick={() => onPick(s)}>
          {DEMO_TYPE_LABEL[s]}
          <span className="svc-count">{counts[s] || 0}</span>
        </button>
      ))}
    </nav>
  )
}

// Small tags on a lead row: do not contact, possible duplicate, follow-up due, missing reason
function LeadTags({ lead, dueToday, dupOf, isAdmin }) {
  const tags = []
  if (lead.do_not_contact) tags.push(<span key="dnc" className="tag tag-dnc">Do not contact</span>)
  if (dupOf) tags.push(<span key="dup" className="tag tag-dup">Possible duplicate of {dupOf.ref_code || dupOf.business_name}</span>)
  if (dueToday && !lead.do_not_contact) tags.push(<span key="due" className="tag tag-due">Follow-up due</span>)
  if (isAdmin && !lead.why_chosen && !lead.problem_found) tags.push(<span key="why" className="tag tag-dup">No reason written</span>)
  if (!tags.length) return null
  return <span className="tags">{tags}</span>
}

// Reads the Gmail inbox for real replies (auto-replies ignored). Runs once when the dashboard opens, and on tap.
let repliesCheckedOnce = false
function ReplyChecker({ clientId }) {
  const [pending, startTransition] = useTransition()
  const [msg, setMsg] = useState('')
  const router = useRouter()
  function run() {
    startTransition(async () => {
      const r = await checkReplies({ clientId })
      if (r?.error) return setMsg(r.error)
      const parts = [`${r.checked} sent emails checked`, `${r.replied} real ${r.replied === 1 ? 'reply' : 'replies'}`]
      if (r.auto) parts.push(`${r.auto} auto-${r.auto === 1 ? 'reply' : 'replies'} ignored`)
      if (r.bounced) parts.push(`${r.bounced} bounced (email not working, follow-ups stopped, see the lead note)`)
      setMsg(parts.join(', ') + '.' + (r.problems?.length ? ` ${r.problems.join(' ')}` : ''))
      if (r.replied || r.bounced) router.refresh()
    })
  }
  useEffect(() => { if (!repliesCheckedOnce) { repliesCheckedOnce = true; run() } }, [clientId])
  return (
    <div className="settings-row">
      <button type="button" className="btn btn-quiet btn-sm" disabled={pending} onClick={run}>{pending ? 'Checking inbox...' : 'Check replies now'}</button>
      {msg && <p className="sub" role="status">{msg}</p>}
    </div>
  )
}

function SendFollowupButton({ f }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(f.draft_message || '')
  return (
    <span className="fu-send">
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'View follow-up'}</button>
      {open && (
        <span className="fu-box">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label="Follow-up message" />
          <button type="button" className="btn btn-primary btn-sm" disabled={pending || !text.trim()}
            onClick={() => { setError(''); startTransition(async () => { const r = await sendFollowup({ id: f.id, message: text }); if (r?.error) setError(r.error) }) }}>
            {pending ? 'Sending...' : 'Send follow-up'}
          </button>
          {error && <span className="error">{error}</span>}
        </span>
      )}
    </span>
  )
}

// Two lists for field visits: emails delivered (follow up in person) and Oman businesses we could not email
function VisitLists({ leads, outreach, clientName, onOpen }) {
  const [tab, setTab] = useState('sent')
  const [busy, setBusy] = useState(false)
  const bounced = (l) => /Email bounced/i.test(l.notes || '')
  const byLead = {}
  for (const o of outreach) (byLead[o.lead_id] ||= []).push(o)
  const mapOf = (l) => l.google_maps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.business_name} ${l.area || 'Muscat Oman'}`)}`
  const waOf = (l) => { const d = String(l.whatsapp || l.phone || '').split(/[;,/]/)[0].replace(/\D/g, '').replace(/^00/, ''); const n = d.length === 8 ? '968' + d : d; return /^968[79]\d{7}$/.test(n) ? '+' + n : '' }
  const sentOf = (l) => (byLead[l.id] || []).filter((o) => o.channel === 'email' && o.sent_at).sort((a, b) => (b.sent_at || '').localeCompare(a.sent_at || ''))[0]
  const open = (l) => !l.do_not_contact && !['skipped', 'lost'].includes(l.status)
  const delivered = leads.filter((l) => open(l) && sentOf(l) && !bounced(l))
  const toVisit = leads.filter((l) => open(l) && !delivered.includes(l) && (bounced(l) || !l.email))
  const list = tab === 'sent' ? delivered : toVisit
  const statusOf = (l) => {
    if (tab === 'sent') { const o = sentOf(l); return `${o.status === 'replied' ? 'Replied' : 'Email delivered'} ${fmtDate(o.sent_at)}` }
    return bounced(l) ? 'Email bounced, get the right email' : 'No email, give profile by hand'
  }
  async function pdf() {
    setBusy(true)
    try {
      const { downloadVisitList } = await import('@/lib/searchReport')
      await downloadVisitList({
        title: tab === 'sent' ? 'Emails delivered: visit and follow up' : 'To visit: no working email',
        sub: tab === 'sent' ? `${delivered.length} businesses received our email and company profile` : `${toVisit.length} businesses in Oman to visit with the printed company profile`,
        clientName,
        rows: list.map((l) => ({ name: l.business_name, area: l.area, phone: l.phone, whatsapp: waOf(l), email: l.email, website: l.website, map: mapOf(l), status: statusOf(l) })),
      })
    } finally { setBusy(false) }
  }
  return (
    <section className="panel" aria-label="Visit lists">
      <div className="panel-head">
        <h2>Visit lists</h2>
        <button type="button" className="btn btn-quiet" disabled={busy || !list.length} onClick={pdf}>{busy ? 'Creating PDF...' : 'Download PDF'}</button>
      </div>
      <div className="ap-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'sent'} className={tab === 'sent' ? 'ap-tab ap-tab-on' : 'ap-tab'} onClick={() => setTab('sent')}>
          Emails delivered <span className="count">{delivered.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'visit'} className={tab === 'visit' ? 'ap-tab ap-tab-on' : 'ap-tab'} onClick={() => setTab('visit')}>
          To visit (no email) <span className="count">{toVisit.length}</span>
        </button>
      </div>
      <p className="sub">{tab === 'sent' ? 'Sent successfully (bounced ones are left out). Visit them with the printed profile to follow up.' : 'In Oman, but the email bounced or none was found. Visit to get the right email or hand over the profile.'}</p>
      {list.length === 0 ? <p className="empty">Nothing here yet.</p> : (
        <ul className="visit-list">
          {list.map((l) => (
            <li key={l.id} className="visit-row">
              <button type="button" className="link-btn visit-name" onClick={() => onOpen(l.id)}>{l.business_name}</button>
              <span className="sub">{statusOf(l)}</span>
              {l.area && <span className="sub">📍 {l.area}</span>}
              <span className="visit-links">
                {l.phone && <a href={`tel:${String(l.phone).split(/[;,/]/)[0].replace(/[^\d+]/g, '')}`}>📞 {l.phone}</a>}
                {waOf(l) && <a href={`https://wa.me/${waOf(l).slice(1)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                {l.email && <a href={`mailto:${l.email}`}>✉️ {l.email}</a>}
                <a href={mapOf(l)} target="_blank" rel="noreferrer">Map</a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FollowupDone({ id }) {
  const [pending, startTransition] = useTransition()
  return (
    <button className="btn btn-plain fu-done" disabled={pending}
      onClick={() => startTransition(async () => { await completeFollowup({ id, done: true }) })}>
      {pending ? 'Saving...' : 'Done'}
    </button>
  )
}

function DuplicateNote({ lead, dupOf, isAdmin, onOpenLead }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  return (
    <div className="dup-note" role="status">
      <p>
        <strong>Possible duplicate.</strong> This looks like the same business as{' '}
        <button className="link-btn" onClick={() => onOpenLead(dupOf.id)}>
          {dupOf.ref_code ? `${dupOf.ref_code}, ` : ''}{dupOf.business_name}
        </button>{' '}
        ({STATUS[dupOf.status] || dupOf.status}). Check before contacting them again.
      </p>
      {isAdmin && (
        <button className="btn btn-plain" disabled={pending}
          onClick={() => startTransition(async () => {
            const res = await clearDuplicate({ id: lead.id })
            if (res?.error) setError(res.error)
          })}>
          Not a duplicate
        </button>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  )
}

const DNC_REASONS = ['Asked us to stop', 'Not interested', 'Wrong contact person', 'Already a customer', 'Other']

function DncSection({ lead, isAdmin }) {
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState(DNC_REASONS[0])
  const [other, setOther] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function save(on) {
    setError('')
    startTransition(async () => {
      const text = reason === 'Other' ? other : reason
      const res = await setDoNotContact({ id: lead.id, on, reason: text })
      if (res?.error) setError(res.error)
      else setAsking(false)
    })
  }

  if (lead.do_not_contact) {
    return isAdmin ? (
      <section className="drawer-section">
        <h3>Do-not-contact list</h3>
        <p className="muted small">Only take a business off this list if they asked to hear from you again.</p>
        <button className="btn btn-plain" onClick={() => save(false)} disabled={pending}>
          {pending ? 'Saving...' : 'Remove from do-not-contact list'}
        </button>
        {error && <p className="error">{error}</p>}
      </section>
    ) : null
  }

  return (
    <section className="drawer-section">
      <h3>Do not contact</h3>
      {!asking ? (
        <>
          <p className="muted small">If this business said stop or not interested, add it here. Open drafts and follow-ups are cancelled and nobody will write to them again.</p>
          <button className="btn btn-plain btn-danger" onClick={() => setAsking(true)}>Do not contact this business</button>
        </>
      ) : (
        <div className="edit">
          <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
            {DNC_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          {reason === 'Other' && (
            <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Short reason" aria-label="Other reason" maxLength={200} />
          )}
          <div className="edit-actions">
            <button className="btn btn-primary btn-danger-solid" onClick={() => save(true)} disabled={pending}>
              {pending ? 'Saving...' : 'Confirm: do not contact'}
            </button>
            <button className="btn btn-plain" onClick={() => setAsking(false)} disabled={pending}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  )
}

// Outreach mailbox checklist. Without SPF, DKIM and DMARC, emails go to spam.
const MAILBOX_STEPS = [
  { key: 'mailbox_created', label: 'Outreach mailbox created', help: 'A separate address on your own domain, for example sales@yourcompany.com, so your main email stays safe.' },
  { key: 'spf', label: 'SPF record added', help: 'A DNS record that tells inboxes which servers may send email for your domain.' },
  { key: 'dkim', label: 'DKIM signing turned on', help: 'Adds a digital signature to every email, switched on in your email provider and added to DNS.' },
  { key: 'dmarc', label: 'DMARC record added', help: 'A DNS record that tells inboxes what to do with emails that fail SPF or DKIM. Start with p=none.' },
  { key: 'test_passed', label: 'Test email reached the inbox', help: 'A test email sent to Gmail and Outlook arrived in the inbox, not in spam.' },
]

function mailboxProgress(m) {
  const done = MAILBOX_STEPS.filter((s) => m?.[s.key]).length
  return { done, total: MAILBOX_STEPS.length, complete: done === MAILBOX_STEPS.length }
}

function MailboxPanel({ clientId, mailbox, isAdmin, isDemo }) {
  const blank = { outreach_email: '', provider: '', notes: '', ...Object.fromEntries(MAILBOX_STEPS.map((s) => [s.key, false])) }
  const [form, setForm] = useState({ ...blank, ...(mailbox || {}) })
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState('')
  const [pending, startTransition] = useTransition()
  const m = editing ? form : { ...blank, ...(mailbox || {}) }
  const prog = mailboxProgress(m)
  const canEdit = isAdmin && !isDemo

  function save() {
    setMsg('')
    startTransition(async () => {
      const res = await saveMailboxSetup({ clientId, ...form })
      if (res?.error) setMsg(res.error)
      else { setMsg('Saved'); setEditing(false) }
    })
  }

  return (
    <section id="sec-mailbox" className="panel mailbox" aria-label="Email setup">
      <div className="panel-head">
        <h2>Email setup</h2>
        <span className={prog.complete ? 'tag tag-ok' : 'tag tag-due'}>{prog.done} of {prog.total}</span>
      </div>
      <span className="mb-track" aria-hidden="true"><span style={{ width: `${(prog.done / prog.total) * 100}%` }} /></span>
      {m.outreach_email && !editing && <p className="sub">Sends from {m.outreach_email}{m.provider ? `, ${m.provider}` : ''}</p>}

      {editing && (
        <div className="edit mb-fields">
          <input value={form.outreach_email || ''} onChange={(e) => setForm({ ...form, outreach_email: e.target.value })}
            placeholder="Outreach email, e.g. sales@company.com" aria-label="Outreach email" />
          <input value={form.provider || ''} onChange={(e) => setForm({ ...form, provider: e.target.value })}
            placeholder="Provider, e.g. Google Workspace, Zoho, Microsoft 365" aria-label="Email provider" />
        </div>
      )}

      <ul className="mb-list">
        {MAILBOX_STEPS.map((s) => (
          <li key={s.key} className={m[s.key] ? 'mb-item mb-done' : 'mb-item'}>
            {editing ? (
              <label className="mb-check">
                <input type="checkbox" checked={Boolean(form[s.key])} onChange={(e) => setForm({ ...form, [s.key]: e.target.checked })} />
                <span>{s.label}</span>
              </label>
            ) : (
              <span className="mb-check">
                <span className="mb-mark" aria-hidden="true">{m[s.key] ? '✓' : ''}</span>
                <span>{s.label}<span className="sr-only">{m[s.key] ? ', done' : ', not done'}</span></span>
              </span>
            )}
            {!m[s.key] && <span className="mb-help">{s.help}</span>}
          </li>
        ))}
      </ul>

      {editing && (
        <textarea rows={2} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })}
          placeholder="Notes, e.g. waiting for client's IT to add DNS records" aria-label="Notes" />
      )}
      {!editing && m.notes && <p className="note small">{m.notes}</p>}

      {!prog.complete && !editing && !isAdmin && (
        <p className="muted small">KS Tech finishes these steps with you before the first emails go out.</p>
      )}

      {canEdit && (
        <div className="edit-actions">
          {editing ? (
            <>
              <button className="btn btn-primary" onClick={save} disabled={pending}>{pending ? 'Saving...' : 'Save'}</button>
              <button className="btn btn-plain" onClick={() => { setEditing(false); setForm({ ...blank, ...(mailbox || {}) }) }} disabled={pending}>Cancel</button>
            </>
          ) : (
            <button className="btn btn-quiet" onClick={() => setEditing(true)}>Update checklist</button>
          )}
          {msg && <span className={msg === 'Saved' ? 'ok' : 'error'} role="status">{msg}</span>}
        </div>
      )}
    </section>
  )
}


function EmailScreen({ mode, lead, leadOutreach, drafts, leadById, isDemo, demoStep, clientId, kind, onClose, onRefresh }) {
  const fromFor = useFrom()
  const FROM_DEMO = DEMO_FROM[kind] || DEMO_FROM.leadgen
  const leadDrafts = leadOutreach.filter((o) => o.status === 'draft')
  const [lang, setLang] = useState(leadDrafts.find((o) => (o.language || 'en') === 'en') ? 'en' : leadDrafts[0]?.language || 'en')
  const leadDraft = leadDrafts.find((o) => (o.language || 'en') === lang) || leadDrafts[0]
  const history = leadOutreach.filter((o) => o.status !== 'draft')
  const allDrafts = onePerLead(drafts)
  const [view, setView] = useState(mode === 'all' ? 'all' : 'single')
  const [confirmReject, setConfirmReject] = useState(mode === 'rejectAll')
  const [editing, setEditing] = useState(false)
  const [subject, setSubject] = useState(leadDraft?.subject || '')
  const [body, setBody] = useState(leadDraft?.message_draft || '')
  const [progress, setProgress] = useState({ done: 0, total: 0, names: [] })
  const [result, setResult] = useState(null) // { kind: 'sent' | 'approved' | 'rejected', names: [] }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [writing, setWriting] = useState(false)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); if (!busy) onClose() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy, onClose])

  const wait = (ms) => new Promise((r) => setTimeout(r, ms))

  async function approveList(list, edits) {
    setError('')
    setBusy(true)
    const names = list.map((o) => leadById[o.lead_id]?.business_name || 'Lead')
    setView('sending')
    setProgress({ done: 0, total: list.length, names })

    // Save edits first (approves that one email)
    if (edits) {
      const res = await reviewOutreach({ id: list[0].id, action: 'approve', message: edits.body, subject: edits.subject })
      if (res?.error) { setError(res.error); setBusy(false); setView('single'); return }
    }

    if (isDemo) {
      for (let i = 0; i < list.length; i++) {
        await wait(900)
        setProgress({ done: i + 1, total: list.length, names })
      }
      const res = await demoSend(list.map((o) => o.id))
      if (res?.error) { setError(res.error); setBusy(false); setView('single'); return }
      setResult({ kind: 'sent', names })
    } else {
      for (let i = 0; i < list.length; i++) {
        if (!(edits && i === 0)) {
          const res = await reviewOutreach({ id: list[i].id, action: 'approve' })
          if (res?.error) { setError(res.error); break }
        }
        setProgress({ done: i + 1, total: list.length, names })
      }
      setResult({ kind: 'approved', names })
    }
    setBusy(false)
    setView('done')
    onRefresh()
  }

  async function reject() {
    setBusy(true)
    const res = await reviewOutreach({ id: leadDraft.id, action: 'reject' })
    setBusy(false)
    if (res?.error) { setError(res.error); return }
    setResult({ kind: 'rejected', names: [lead.business_name] })
    setView('done')
    onRefresh()
  }

  // Reject every waiting message at once (both language versions), nothing is sent
  async function rejectAll() {
    setError('')
    setBusy(true)
    const names = allDrafts.map((o) => leadById[o.lead_id]?.business_name || 'Lead')
    let failed = 0
    for (const o of drafts) {
      const res = await reviewOutreach({ id: o.id, action: 'reject' })
      if (res?.error && res.error !== 'This email was already reviewed.') failed++
    }
    setBusy(false)
    setConfirmReject(false)
    if (failed) setError(`${failed} message${failed === 1 ? '' : 's'} could not be rejected. Refresh and try again.`)
    setResult({ kind: 'rejectedAll', names })
    setView('done')
    onRefresh()
  }

  async function askAgentToWrite() {
    setWriting(true)
    setError('')
    await wait(2500)
    const res = await demoAction('draft', clientId)
    setWriting(false)
    if (res?.error) setError(res.error)
    onClose()
    onRefresh()
  }

  return (
    <div className="overlay overlay-top" onClick={() => !busy && onClose()}>
      <div className="mail" role="dialog" aria-modal="true" aria-label="Email" onClick={(e) => e.stopPropagation()}>
        <div className="mail-head">
          <h2>
            {view === 'all' ? (confirmReject ? `Reject all messages (${allDrafts.length})` : `Approve all messages (${allDrafts.length})`)
              : view === 'sending' ? (isDemo ? 'Sending' : 'Approving')
              : view === 'done' ? 'Done'
              : `Email to ${lead?.business_name}`}
          </h2>
          <button className="btn btn-plain" onClick={onClose} disabled={busy}>Close</button>
        </div>

        {view === 'single' && (
          <div className="mail-body">
            {leadDraft ? (
              <>
                <div className="mail-top">
                  <p className="badge-wait">Waiting for your approval</p>
                  <WhyLead lead={lead} compact />
                </div>
                {leadDrafts.length > 1 && (
                  <div className="lang-switch" role="group" aria-label="Message language">
                    {leadDrafts.map((d) => {
                      const l = d.language || 'en'
                      return (
                        <button key={d.id} type="button" className={l === (leadDraft.language || 'en') ? 'btn btn-primary' : 'btn btn-plain'}
                          disabled={busy || editing}
                          onClick={() => { setLang(l); setSubject(d.subject || ''); setBody(d.message_draft || '') }}>
                          {LANG_LABEL[l] || l}
                        </button>
                      )
                    })}
                    <span className="sub">Approve one version; the other is cancelled.</span>
                  </div>
                )}
                <dl className="mail-fields">
                  <dt>From</dt><dd>{isDemo ? FROM_DEMO : leadDraft.channel === 'whatsapp' ? 'Your WhatsApp' : `${leadDraft.sender_name ? leadDraft.sender_name + ' ' : ''}<${fromFor(leadDraft.file_kind)}>`}</dd>
                  <dt>To</dt><dd>{lead.email || lead.business_name}
                    {lead.email && emailMatch(lead.email, lead.business_name, lead.website) !== 'ok' && emailMatch(lead.email, lead.business_name, lead.website) !== 'free' && (
                      <span className="error small"> Looks like another company's or a sample email. Fix it on the lead.</span>)}</dd>
                  {leadDraft.attachment_name && (<><dt>Attachment</dt><dd className="draft-attach">📎 {leadDraft.attachment_name}</dd></>)}
                  <dt>Subject</dt>
                  <dd>
                    {editing
                      ? <input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" />
                      : subject}
                  </dd>
                </dl>
                {editing
                  ? <textarea rows={10} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message" dir={RTL.includes(leadDraft.language) ? 'rtl' : undefined} />
                  : <p className="mail-text" dir={RTL.includes(leadDraft.language) ? 'rtl' : undefined}>{body}</p>}
                {error && <p className="error">{error}</p>}
                <div className="mail-actions">
                  <button className="btn btn-brass btn-lg" disabled={busy}
                    onClick={() => approveList([leadDraft], editing ? { subject, body } : null)}>
                    {isDemo ? 'Approve and send' : 'Approve'}
                  </button>
                  {!editing && <button className="btn btn-quiet" onClick={() => setEditing(true)} disabled={busy}>Edit</button>}
                  {editing && <button className="btn btn-plain" onClick={() => { setEditing(false); setSubject(leadDraft.subject || ''); setBody(leadDraft.message_draft || '') }}>Cancel edit</button>}
                  <button className="btn btn-plain" onClick={reject} disabled={busy}>Reject</button>
                  {allDrafts.length > 1 && (
                    <>
                      <button className="link-btn small push-right" onClick={() => { setConfirmReject(false); setView('all') }} disabled={busy}>
                        Approve all ({allDrafts.length})
                      </button>
                      <button className="link-btn small" onClick={() => { setConfirmReject(true); setView('all') }} disabled={busy}>
                        Reject all ({allDrafts.length})
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : history.length > 0 ? (
              <>
                {history.map((o) => (
                  <div key={o.id} className="mail-sent">
                    <p className={o.status === 'rejected' ? 'badge-reject' : 'badge-sent'}>
                      {o.status === 'rejected' ? 'Rejected'
                        : o.status === 'approved' ? 'Approved, waiting to be sent'
                        : o.status === 'replied' ? `Sent ${fmtDate(o.sent_at)}, replied ${fmtDate(o.replied_at)}`
                        : `Sent ${fmtDate(o.sent_at)}`}
                    </p>
                    {o.subject && <p className="draft-subject">{o.subject}</p>}
                    {o.attachment_name && <p className="draft-attach">📎 Attached: {o.attachment_name}</p>}
                    <p className="mail-text">{o.message_sent || o.message_draft}</p>
                  </div>
                ))}
              </>
            ) : (
              <div className="mail-empty">
                <p>The agent has not written a message for {lead?.business_name} yet.</p>
                {isDemo && demoStep === 2 && (
                  <button className="btn btn-brass btn-lg" onClick={askAgentToWrite} disabled={writing}>
                    {writing ? 'Writing messages...' : 'Ask the agent to write messages'}
                  </button>
                )}
                {error && <p className="error">{error}</p>}
              </div>
            )}
          </div>
        )}

        {view === 'all' && (
          <div className="mail-body">
            <p className="muted">Read through the messages, then approve them together.{allDrafts.length < drafts.length ? ' Where a lead has two languages, the English version is used.' : ''}</p>
            <ul className="mail-list">
              {allDrafts.map((o) => (
                <li key={o.id}>
                  <details>
                    <summary>
                      <span className="biz">{leadById[o.lead_id]?.business_name}</span>
                      <span className="sub">{o.subject}</span>
                    </summary>
                    <p className="mail-text">{o.message_draft}</p>
                  </details>
                </li>
              ))}
            </ul>
            {error && <p className="error">{error}</p>}
            {confirmReject ? (
              <div className="mail-actions">
                <p className="error" role="alert">Reject all {allDrafts.length} messages? None of them will be sent.</p>
                <button className="btn btn-danger btn-lg" disabled={busy || drafts.length === 0} onClick={rejectAll}>
                  {busy ? 'Rejecting...' : `Yes, reject all ${allDrafts.length}`}
                </button>
                <button className="btn btn-plain" disabled={busy} onClick={() => setConfirmReject(false)}>Cancel</button>
              </div>
            ) : (
              <div className="mail-actions">
                <button className="btn btn-brass btn-lg" disabled={busy || allDrafts.length === 0} onClick={() => approveList(allDrafts, null)}>
                  {isDemo ? `Approve and send all ${allDrafts.length}` : `Approve all ${allDrafts.length}`}
                </button>
                <button className="btn btn-plain" disabled={busy || allDrafts.length === 0} onClick={() => setConfirmReject(true)}>
                  Reject all {allDrafts.length}
                </button>
                {lead && <button className="btn btn-plain" onClick={() => setView('single')}>Back</button>}
              </div>
            )}
          </div>
        )}

        {view === 'sending' && (
          <div className="mail-body mail-center">
            <Radar active progress={progress.total ? progress.done / progress.total : null} size="lg" />
            <p className="mail-status">
              {isDemo ? `Sending from ${FROM_DEMO}` : 'Saving your approval'}
            </p>
            <ul className="send-list">
              {progress.names.map((n, i) => (
                <li key={n + i} className={i < progress.done ? 'ok-row' : ''}>
                  <span>{n}</span>
                  <span>{i < progress.done ? (isDemo ? 'Sent' : 'Approved') : 'Waiting'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {view === 'done' && result && (
          <div className="mail-body mail-center">
            <span className={result.kind.startsWith('rejected') ? 'done-mark done-mark-muted' : 'done-mark'} aria-hidden="true">
              {result.kind.startsWith('rejected') ? '×' : '✓'}
            </span>
            <p className="mail-status">
              {result.kind === 'sent' && `${result.names.length} email${result.names.length === 1 ? '' : 's'} sent`}
              {result.kind === 'approved' && `${result.names.length} email${result.names.length === 1 ? '' : 's'} approved`}
              {result.kind === 'rejected' && 'Email rejected'}
              {result.kind === 'rejectedAll' && `${result.names.length} message${result.names.length === 1 ? '' : 's'} rejected`}
            </p>
            <p className="muted center">
              {result.kind === 'sent' && 'Replies will come to your inbox. The agent schedules a follow-up in 3 days for anyone who does not reply.'}
              {result.kind === 'approved' && 'Next step: send it from your own email. You will find it under "Approved, waiting for you to send" on your dashboard.'}
              {result.kind === 'rejected' && 'This email will not be sent. The agent will not contact this business unless you ask.'}
              {result.kind === 'rejectedAll' && 'None of these messages will be sent. The approval list is now clear.'}
            </p>
            {error && <p className="error">{error}</p>}
            <button className="btn btn-primary" onClick={onClose}>Back to dashboard</button>
          </div>
        )}
      </div>
    </div>
  )
}
