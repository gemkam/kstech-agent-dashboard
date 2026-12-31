import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { geocode, fetchOverpassOn } from '@/lib/liveSearch'
import { findEmail } from '@/lib/emailFinder'
import { searchYellowPagesOn } from '@/lib/yellowPages'
import { analyzeFile, targetsForJob } from '@/lib/fileAnalysis'
import { convertResume } from '@/lib/cv/convert'

// Server side of the live map search. Signed-in users only.
// Searches a self-made profile can run per day (KS Tech's own search credits are shared by everyone)
const DAILY = { gmaps: 30, email: 120, analyze: 10, convert: 10, jobTargets: 20 }
export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function POST(request) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })

  let body
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request.' }, { status: 400 }) }

  if (Object.hasOwn(DAILY, String(body.action))) {
    // 0 for KS Tech and demo logins; before the profile SQL is run the function is missing and nothing is limited
    const { data: used } = await supabase.rpc('count_usage', { p_kind: body.action })
    if (Number(used) > DAILY[body.action]) return NextResponse.json({ error: 'Daily limit reached for your profile. It starts again tomorrow.' }, { status: 429 })
  }

  try {
    if (body.action === 'geocode') {
      const place = String(body.place || '').slice(0, 80)
      if (!place) return NextResponse.json({ error: 'No place given.' }, { status: 400 })
      return NextResponse.json({ point: await geocode(place, /^[A-Z]{2}$/i.test(String(body.country || '')) ? body.country : 'OM') })
    }
    if (body.action === 'overpass') {
      const query = String(body.query || '')
      // only our own search queries: read-only map queries, limited size
      if (!query.startsWith('[out:json]') || query.length > 4000) {
        return NextResponse.json({ error: 'Bad query.' }, { status: 400 })
      }
      return NextResponse.json({ data: await fetchOverpassOn(query, body.server) })
    }
    // Find a business's email: own website first, then web search
    if (body.action === 'email') {
      const r = await findEmail({ name: String(body.name || '').slice(0, 120), website: body.website ? String(body.website).slice(0, 300) : null, area: String(body.area || '').slice(0, 80), role: ['resume', 'portfolio'].includes(body.role) ? body.role : null, country: String(body.country || 'OM').slice(0, 2) })
      return NextResponse.json(r)
    }
    // Read an uploaded resume / portfolio and suggest the niche and target companies
    // Company types that hire one job title (AI picks from every type)
    if (body.action === 'jobTargets') {
      const targets = await targetsForJob({ role: String(body.role || ''), country: String(body.country || 'OM').slice(0, 2) })
      return NextResponse.json({ targets: targets || [] })
    }
    if (body.action === 'analyze') {
      const url = String(body.url || '')
      const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/`
      if (!url.startsWith(base) || url.length > 500) return NextResponse.json({ error: 'Only files uploaded here can be read.' }, { status: 400 })
      const kind = body.kind === 'portfolio' ? 'portfolio' : 'resume'
      return NextResponse.json(await analyzeFile({ url, kind, country: String(body.country || 'OM').slice(0, 2) }))
    }
    // Rewrite an uploaded resume into the CV format the chosen country expects, save it as a new PDF
    if (body.action === 'convert') {
      const url = String(body.url || '')
      const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolios/`
      if (!url.startsWith(base) || url.length > 500) return NextResponse.json({ error: 'Only files uploaded here can be converted.' }, { status: 400 })
      const folder = url.slice(base.length).split('/')[0]
      return NextResponse.json(await convertResume({ url, country: String(body.country || 'OM').slice(0, 2), folder, supabase, originalName: String(body.name || '').slice(0, 150) }))
    }
    // Which extra sources have keys set in Vercel (no key values are sent)
    if (body.action === 'sources') {
      return NextResponse.json({ google: Boolean(process.env.SERPER_API_KEY), tavily: Boolean(process.env.TAVILY_API_KEY), tomtom: Boolean(process.env.TOMTOM_API_KEY), yellowpages: true })
    }
    // Search credits left (Settings > Search credits). Only numbers are sent back, never keys.
    if (body.action === 'usage') {
      return NextResponse.json(await searchUsage())
    }
    // Yellow Pages Oman search (free, no key). Read-only: one public results page per call.
    if (body.action === 'yp') {
      const q = String(body.q || '').replace(/[^\w\s&'\-\u0600-\u06FF]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
      if (!q) return NextResponse.json({ error: 'No search words given.' }, { status: 400 })
      const page = Math.max(1, Math.min(5, Number(body.page) || 1))
      return NextResponse.json(await searchYellowPagesOn(q, page))
    }
    // Google Maps listings through Serper (needs SERPER_API_KEY; each call uses 3 of its credits)
    if (body.action === 'gmaps') {
      const key = process.env.SERPER_API_KEY
      if (!key) return NextResponse.json({ error: 'Google search is not switched on yet.' }, { status: 400 })
      const q = String(body.q || '').slice(0, 120)
      const lat = Number(body.lat), lon = Number(body.lon), km = Math.min(100, Math.max(1, Number(body.km) || 5))
      if (!q || !Number.isFinite(lat) || !Number.isFinite(lon)) return NextResponse.json({ error: 'Bad query.' }, { status: 400 })
      const zoom = km <= 3 ? 14 : km <= 7 ? 13 : km <= 15 ? 12 : km <= 30 ? 11 : 10
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 20000)
      try {
        const res = await fetch('https://google.serper.dev/maps', {
          method: 'POST',
          headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ q, ll: `@${lat},${lon},${zoom}z`, gl: /^[A-Z]{2}$/i.test(String(body.country || '')) ? String(body.country).toLowerCase() : 'om', hl: 'en', page: Number(body.page) || 1 }),
          signal: ctrl.signal,
        })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) return NextResponse.json({ error: d.message || `Google search answered HTTP ${res.status}` }, { status: 502 })
        const places = (d.places || []).map((p) => ({
          title: p.title, address: p.address, lat: p.latitude, lon: p.longitude, phone: p.phoneNumber || null,
          website: p.website || null, type: p.type || null, rating: p.rating ?? null, reviews: p.ratingCount ?? null, cid: p.cid || p.placeId || null,
        }))
        return NextResponse.json({ places })
      } finally { clearTimeout(timer) }
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: String(e?.message || e).slice(0, 200) }, { status: 502 })
  }
}

async function getJson(url, headers) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 12000)
  try {
    const res = await fetch(url, { headers, cache: 'no-store', signal: ctrl.signal })
    const d = await res.json().catch(() => ({}))
    return { ok: res.ok, status: res.status, d }
  } finally { clearTimeout(t) }
}

async function searchUsage() {
  const out = {}
  const tav = process.env.TAVILY_API_KEY
  const ser = process.env.SERPER_API_KEY
  await Promise.all([
    (async () => {
      if (!tav) { out.tavily = { on: false }; return }
      try {
        const { ok, status, d } = await getJson('https://api.tavily.com/usage', { Authorization: `Bearer ${tav}` })
        if (!ok) { out.tavily = { on: true, error: `Tavily answered HTTP ${status}` }; return }
        const a = d.account || {}, k = d.key || {}
        const limit = Number(a.plan_limit ?? k.limit) || null
        const used = Number(a.plan_usage ?? k.usage) || 0
        out.tavily = { on: true, plan: a.current_plan || null, used, limit, left: limit ? Math.max(0, limit - used) : null }
      } catch (e) { out.tavily = { on: true, error: 'Could not reach Tavily.' } }
    })(),
    (async () => {
      if (!ser) { out.serper = { on: false }; return }
      try {
        const { ok, status, d } = await getJson('https://google.serper.dev/account', { 'X-API-KEY': ser })
        if (!ok) { out.serper = { on: true, error: `Serper answered HTTP ${status}` }; return }
        const left = Number(d.balance ?? d.credits ?? d.remaining)
        out.serper = Number.isFinite(left) ? { on: true, left } : { on: true, error: 'Serper did not send a balance.' }
      } catch (e) { out.serper = { on: true, error: 'Could not reach Serper.' } }
    })(),
    (async () => {
      const hk = process.env.HUNTER_API_KEY
      if (!hk) { out.hunter = { on: false }; return }
      try {
        const { ok, status, d } = await getJson(`https://api.hunter.io/v2/account?api_key=${encodeURIComponent(hk)}`, {})
        if (!ok) { out.hunter = { on: true, error: `Hunter answered HTTP ${status}` }; return }
        const v = d?.data?.requests?.verifications || {}
        const limit = Number(v.available) || null
        const used = Number(v.used) || 0
        out.hunter = { on: true, used, limit, left: limit ? Math.max(0, limit - used) : null }
      } catch (e) { out.hunter = { on: true, error: 'Could not reach Hunter.' } }
    })(),
  ])
  out.checked = new Date().toISOString()
  return out
}
