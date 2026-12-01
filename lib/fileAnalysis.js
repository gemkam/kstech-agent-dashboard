// Server only: read an uploaded resume or company portfolio and suggest
// the niche plus up to 4 types of target companies to send it to.
// AI (Groq, free key GROQ_API_KEY) when set; otherwise a keyword check. Photos need the AI key.
import { AUDIENCES, BUYER_TYPES, MAX_TYPES } from '@/lib/liveSearch'

const MAX_BYTES = 10 * 1024 * 1024

export async function readFileText(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Could not open the file (HTTP ${res.status})`)
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.length > MAX_BYTES) throw new Error('File is bigger than 10 MB')
  const type = res.headers.get('content-type') || ''
  const name = url.toLowerCase()
  if (type.includes('pdf') || name.endsWith('.pdf')) {
    const { extractText, getDocumentProxy } = await import('unpdf')
    const pdf = await getDocumentProxy(buf)
    const { text } = await extractText(pdf, { mergePages: true })
    return { kind: 'text', text: String(text || '') }
  }
  if (name.endsWith('.docx') || type.includes('wordprocessingml')) {
    const { unzipSync, strFromU8 } = await import('fflate')
    const files = unzipSync(buf, { filter: (f) => f.name === 'word/document.xml' })
    const xml = files['word/document.xml'] ? strFromU8(files['word/document.xml']) : ''
    const text = xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    return { kind: 'text', text }
  }
  if (name.endsWith('.doc') || type.includes('msword')) {
    // old Word: pull the readable text out of the binary
    const text = Buffer.from(buf).toString('latin1').replace(/[^\x20-\x7E\n]+/g, ' ').replace(/\s{2,}/g, ' ')
    return { kind: 'text', text }
  }
  if (type.startsWith('image/') || /\.(jpe?g|png|webp)$/.test(name)) {
    return { kind: 'image', mime: type.startsWith('image/') ? type : 'image/jpeg', base64: Buffer.from(buf).toString('base64') }
  }
  throw new Error('Unknown file type')
}

// ---------- keyword check (no AI key) ----------
// [what the file shows, niche name, [target type, why] ...]
const RESUME_RULES = [
  [/\b(network\w*|cisco|ccna|server|it support|infrastructure|helpdesk|help desk|system admin\w*|active directory|data cent(er|re)|it operations|microsoft 365|windows server)\b/i, 'IT operations and networking', [
    ['schools', 'Needs IT staff for networks, labs and systems'], ['universities', 'Large campus IT and network teams'],
    ['hospitals', 'IT support for hospital systems and networks'], ['banks', 'IT infrastructure and support teams'],
    ['hotels', 'IT for guest Wi-Fi, POS and systems'], ['offices', 'Company IT support and administration']]],
  [/\b(web develop\w*|software|developer|programm\w*|javascript|react|next\.js|python|php|full.?stack)\b/i, 'Software and web development', [
    ['offices', 'In-house development and digital teams'], ['banks', 'Digital banking and software teams'],
    ['universities', 'Systems and web teams'], ['logistics', 'Tracking and operations software']]],
  [/\b(teach\w*|lecturer|trainer|tutor|instructor|curriculum|classroom)\b/i, 'Teaching and training', [
    ['schools', 'Hires teachers and trainers'], ['universities', 'Hires lecturers and instructors'],
    ['training centres', 'Hires trainers for courses']]],
  [/\b(nurs\w*|doctor|physician|medical|clinical|pharmac\w*|patient|radiolog\w*|lab technician)\b/i, 'Healthcare', [
    ['hospitals', 'Hires doctors, nurses and medical staff'], ['clinics', 'Hires medical and clinic staff'], ['pharmacies', 'Hires pharmacists and staff']]],
  [/\b(civil engineer\w*|site engineer|construction|quantity survey\w*|mep|hvac|autocad|project engineer|foreman)\b/i, 'Engineering and construction', [
    ['construction and contracting', 'Hires engineers and site staff'], ['oil and gas', 'Hires engineers for projects'],
    ['manpower and recruitment', 'Places engineers with clients']]],
  [/\b(oil|gas|petroleum|drilling|hse|safety officer|nebosh|iosh|rig)\b/i, 'Oil, gas and HSE', [
    ['oil and gas', 'Hires technical and HSE staff'], ['construction and contracting', 'Needs HSE and site staff'],
    ['manpower and recruitment', 'Supplies staff to oil and gas companies']]],
  [/\b(account\w*|finance|audit\w*|bookkeep\w*|payroll|tally|quickbooks|acca|cpa)\b/i, 'Accounting and finance', [
    ['banks', 'Hires finance and accounts staff'], ['offices', 'Company accounts departments'], ['construction and contracting', 'Project accounts and payroll']]],
  [/\b(chef|cook|hospitality|front office|housekeep\w*|waiter|f&b|food and beverage|barista)\b/i, 'Hospitality', [
    ['hotels', 'Hires hospitality staff'], ['restaurants', 'Hires kitchen and service staff'], ['cafes', 'Hires baristas and service staff']]],
  [/\b(driver|logistic\w*|warehouse|supply chain|courier|fleet|store ?keeper|inventory)\b/i, 'Logistics and transport', [
    ['logistics', 'Hires drivers and warehouse staff'], ['rent a car', 'Hires drivers and fleet staff'], ['supermarkets', 'Hires store and stock staff']]],
  [/\b(sales|marketing|digital marketing|social media|business development|customer service)\b/i, 'Sales and marketing', [
    ['offices', 'Company sales and marketing teams'], ['car businesses', 'Hires sales staff'], ['real estate offices', 'Hires sales agents'], ['supermarkets', 'Hires sales and marketing staff']]],
  [/\b(human resources|hr officer|recruit\w*|talent acquisition)\b/i, 'Human resources', [
    ['manpower and recruitment', 'Hires recruiters and HR staff'], ['hotels', 'Large HR teams'], ['construction and contracting', 'HR for large workforces']]],
  [/\b(mechanic|automotive|technician|electrician|plumber|welder)\b/i, 'Technical trades', [
    ['car businesses', 'Hires mechanics and technicians'], ['construction and contracting', 'Hires technicians and trades'], ['hotels', 'Maintenance teams']]],
]
const PORTFOLIO_RULES = [
  [/\b(network\w*|cctv|it solutions|it services|infrastructure|amc|helpdesk|server|wi-?fi|software|web develop\w*|automation)\b/i, 'IT and CCTV'],
  [/\b(travel|tickets|umrah|visa|tours?)\b/i, 'travel agencies'],
  [/\b(rent a car|car rental|leasing)\b/i, 'rent a car'],
  [/\b(cleaning|facility management|housekeeping)\b/i, 'facility management and cleaning'],
  [/\b(printing|signage|banners?|brochures?)\b/i, 'printing and signage'],
  [/\b(catering|meals|canteen)\b/i, 'corporate catering'],
  [/\b(training|courses|institute|certification)\b/i, 'training institutes'],
  [/\b(manpower|recruitment|staffing|outsourcing)\b/i, 'manpower and recruitment'],
  [/\b(pest|termite|fumigation)\b/i, 'pest control'],
  [/\b(furniture|fit-?out|interiors?)\b/i, 'office furniture'],
]

function count(re, text) {
  const g = new RegExp(re.source, 'gi')
  return (text.match(g) || []).length
}

function byKeywords(text, kind) {
  if (kind === 'portfolio') {
    const scored = PORTFOLIO_RULES.map(([re, niche]) => ({ niche, n: count(re, text) })).filter((x) => x.n).sort((a, b) => b.n - a.n)
    if (!scored.length) return null
    const niche = scored[0].niche
    return {
      niche, summary: `The portfolio shows a company offering ${niche}.`,
      targets: AUDIENCES[niche].map(([type, why]) => ({ type, why })),
      how: 'keyword check',
    }
  }
  const scored = RESUME_RULES.map(([re, niche, targets]) => ({ niche, targets, n: count(re, text) })).filter((x) => x.n).sort((a, b) => b.n - a.n)
  if (!scored.length) return null
  const targets = []
  for (const s of scored.slice(0, 3)) for (const [type, why] of s.targets) {
    if (targets.length < MAX_TYPES && !targets.some((t) => t.type === type)) targets.push({ type, why })
  }
  return {
    niche: scored[0].niche,
    summary: `The resume shows ${scored.slice(0, 2).map((s) => s.niche.toLowerCase()).join(' and ')} experience.`,
    targets, how: 'keyword check',
  }
}

// ---------- AI (Groq) ----------
async function byAI(file, kind) {
  const key = process.env.GROQ_API_KEY
  if (!key) return null
  const list = BUYER_TYPES.join(', ')
  const ask = kind === 'resume'
    ? `This is a job seeker's resume. Work out his field (the niche) and which types of companies in Muscat, Oman would hire him.`
    : `This is a company's portfolio or profile. Work out what the company sells (the niche) and which types of companies in Muscat, Oman would buy from it.`
  const prompt = `${ask}
Choose up to ${MAX_TYPES} target types ONLY from this list, best first: ${list}.
Answer with JSON only: {"niche":"short field name","summary":"one sentence about the ${kind}","targets":[{"type":"one from the list","why":"short reason, under 12 words"}]}`
  const content = file.kind === 'image'
    ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${file.mime};base64,${file.base64}` } }]
    : `${prompt}\n\n--- ${kind.toUpperCase()} ---\n${file.text.slice(0, 12000)}`
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 40000)
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: file.kind === 'image' ? 'meta-llama/llama-4-scout-17b-16e-instruct' : 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content }],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      }),
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    const d = await res.json()
    const out = JSON.parse(d.choices?.[0]?.message?.content || '{}')
    const targets = (Array.isArray(out.targets) ? out.targets : [])
      .map((x) => ({ type: String(x.type || '').toLowerCase().trim(), why: String(x.why || '').slice(0, 120) }))
      .filter((x) => BUYER_TYPES.includes(x.type))
      .filter((x, i, a) => a.findIndex((y) => y.type === x.type) === i)
      .slice(0, MAX_TYPES)
    if (!targets.length) return null
    return { niche: String(out.niche || '').slice(0, 60) || 'General', summary: String(out.summary || '').slice(0, 240), targets, how: 'AI' }
  } catch { return null } finally { clearTimeout(t) }
}

export async function analyzeFile({ url, kind }) {
  const file = await readFileText(url)
  if (file.kind === 'text' && file.text.replace(/\s/g, '').length < 40) {
    return { error: 'Could not read any text from this file (it may be a scanned image). Upload a PDF or Word file with text, or choose the companies yourself.' }
  }
  const ai = await byAI(file, kind)
  if (ai) return ai
  if (file.kind === 'image') {
    return { error: process.env.GROQ_API_KEY ? 'The AI could not read this photo. Try a PDF or Word file.' : 'Photos need the AI key (GROQ_API_KEY in Vercel) to be read. Upload a PDF or Word file, or choose the companies yourself.' }
  }
  return byKeywords(file.text, kind) || { error: 'Could not tell the field from this file. Choose the companies yourself below.' }
}
