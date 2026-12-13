// Server only: read an uploaded resume or company portfolio and suggest
// the niche plus up to 4 types of target companies to send it to.
// AI (Groq, free key GROQ_API_KEY) when set; otherwise a keyword check. Photos need the AI key.
import { AUDIENCES, BUYER_TYPES, MAX_TYPES } from '@/lib/liveSearch'
import { countryOf } from '@/lib/countries'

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
    // some fonts (e.g. Inter) export punctuation as private-use glyphs: map them back
    const PUA = { '\uE081': '(', '\uE082': ')', '\uE088': '-', '\uE092': ':', '\uE09D': '+' }
    return { kind: 'text', text: String(text || '').replace(/[\uE081\uE082\uE088\uE092\uE09D]/g, (c) => PUA[c]).replace(/[\uE000-\uF8FF]/g, '') }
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
  [/\b(artificial intelligence|machine learning|llm|llms|generative ai|gen ai|rag|langchain|openai|prompt engineer\w*|ai engineer|ai developer|ai.assisted)\b/i, 'AI development', [
    ['offices', 'an AI developer to build tools and automate its work'], ['banks', 'AI developers for digital services and automation'],
    ['universities', 'AI developers for student services and research'], ['logistics', 'AI and automation for tracking and operations'],
    ['hospitals', 'AI tools for patient services and admin'], ['manpower and recruitment', 'AI tools for screening and matching candidates']]],
  [/\b(network\w*|cisco|ccna|server|it support|infrastructure|helpdesk|help desk|system admin\w*|active directory|data cent(er|re)|it operations|microsoft 365|windows server)\b/i, 'IT operations and networking', [
    ['schools', 'IT staff for networks, labs and systems'], ['universities', 'staff for campus IT and networks'],
    ['hospitals', 'IT support for hospital systems and networks'], ['banks', 'IT infrastructure and support staff'],
    ['hotels', 'IT staff for guest Wi-Fi, POS and systems'], ['offices', 'IT support and administration']]],
  [/\b(web develop\w*|software|developer|programm\w*|javascript|react|next\.js|python|php|full.?stack)\b/i, 'Software and web development', [
    ['offices', 'in-house developers'], ['banks', 'developers for digital banking'],
    ['universities', 'developers for its systems and website'], ['logistics', 'developers for tracking and operations software']]],
  [/\b(teach\w*|lecturer|trainer|tutor|instructor|curriculum|classroom)\b/i, 'Teaching and training', [
    ['schools', 'teachers and trainers'], ['universities', 'lecturers and instructors'],
    ['training centres', 'trainers for its courses']]],
  [/\b(nurs\w*|doctor|physician|medical|clinical|pharmac\w*|patient|radiolog\w*|lab technician)\b/i, 'Healthcare', [
    ['hospitals', 'doctors, nurses and medical staff'], ['clinics', 'medical and clinic staff'], ['pharmacies', 'pharmacists and staff']]],
  [/\b(civil engineer\w*|site engineer|construction|quantity survey\w*|mep|hvac|autocad|project engineer|foreman)\b/i, 'Engineering and construction', [
    ['construction and contracting', 'engineers and site staff'], ['oil and gas', 'engineers for its projects'],
    ['manpower and recruitment', 'engineers to place with its clients']]],
  [/\b(oil|gas|petroleum|drilling|hse|safety officer|nebosh|iosh|rig)\b/i, 'Oil, gas and HSE', [
    ['oil and gas', 'technical and HSE staff'], ['construction and contracting', 'HSE and site staff'],
    ['manpower and recruitment', 'staff to supply to oil and gas companies']]],
  [/\b(account\w*|finance|audit\w*|bookkeep\w*|payroll|tally|quickbooks|acca|cpa)\b/i, 'Accounting and finance', [
    ['banks', 'finance and accounts staff'], ['offices', 'staff for its accounts department'], ['construction and contracting', 'staff for project accounts and payroll']]],
  [/\b(chef|cook|hospitality|front office|housekeep\w*|waiter|f&b|food and beverage|barista)\b/i, 'Hospitality', [
    ['hotels', 'hospitality staff'], ['restaurants', 'kitchen and service staff'], ['cafes', 'baristas and service staff']]],
  [/\b(driver|logistic\w*|warehouse|supply chain|courier|fleet|store ?keeper|inventory)\b/i, 'Logistics and transport', [
    ['logistics', 'drivers and warehouse staff'], ['rent a car', 'drivers and fleet staff'], ['supermarkets', 'store and stock staff']]],
  [/\b(sales|marketing|digital marketing|social media|business development|customer service)\b/i, 'Sales and marketing', [
    ['offices', 'sales and marketing staff'], ['car businesses', 'sales staff'], ['real estate offices', 'sales agents'], ['supermarkets', 'sales and marketing staff']]],
  [/\b(human resources|hr officer|recruit\w*|talent acquisition)\b/i, 'Human resources', [
    ['manpower and recruitment', 'recruiters and HR staff'], ['hotels', 'HR staff'], ['construction and contracting', 'HR staff for a large workforce']]],
  [/\b(mechanic|automotive|technician|electrician|plumber|welder)\b/i, 'Technical trades', [
    ['car businesses', 'mechanics and technicians'], ['construction and contracting', 'technicians and tradesmen'], ['hotels', 'maintenance staff']]],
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

// The name at the very top of the file (first lines, or the first words when the PDF text has no line breaks)
const NOT_NAME = /^(resume|curriculum|vitae|cv|profile|portfolio|summary|objective|contact|address|mobile|phone|email|it|hr|ms|mr|mrs|dr|eng)$/i
export function nameFromTop(text) {
  const lines = String(text || '').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10)
  for (const line of lines) {
    const first = line.split(/\s*[|•·,:–—]\s*|\s{2,}/)[0].trim()
    if (/^[A-Za-z][A-Za-z.'-]+( [A-Za-z][A-Za-z.'-]+){1,4}$/.test(first) && !/resume|curriculum|vitae|profile|portfolio/i.test(first)) return tidyName(first)
  }
  // no line breaks: take the first 2 to 4 capitalised words
  const words = (lines[0] || '').split(' ')
  const run = []
  for (const w of words) {
    if (run.length >= 4 || !/^[A-Z][A-Za-z.'-]+$/.test(w) || NOT_NAME.test(w) || (w.length <= 3 && w === w.toUpperCase())) break
    run.push(w)
  }
  return run.length >= 2 ? tidyName(run.join(' ')) : ''
}
// "KAMRAN ZIA SIDDIQUEE" -> "Kamran Zia Siddiquee"
function tidyName(n) {
  return n === n.toUpperCase() ? n.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : n
}

// Name, contact and key points without AI: simple text checks
function details(text, kind) {
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const person = nameFromTop(text)
  const email = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [''])[0]
  const phone = (text.match(/\+?\d[\d\s-]{7,15}\d/) || [''])[0].trim()
  const strong = kind === 'resume'
    ? /(\d+\+?\s*years|certified|certification|ccna|bachelor|master|degree|managed|led |supervis|trained|promot)/i
    : /(clients?|projects?|services?|years|certified|partners?|delivered|solutions?)/i
  const highlights = lines.filter((l) => l.length > 25 && l.length < 220 && strong.test(l) && !l.includes('@') && !l.includes('|') && /^[•\-*·\s]*[A-Z0-9]/.test(l) && !/^[•\-*·\s]*[\w-]{1,12}\.\s/.test(l))
    .slice(0, 4).map((l) => l.replace(/^[•\-*·\s]+/, '').slice(0, 160))
  const years = text.match(/(\d{1,2})\+?\s*years/i)
  // location: a short line near the top that names a city or country (e.g. "Al Khuwair, Muscat, Oman")
  const place = lines.slice(0, 15).find((l) => l.length < 70 && !l.includes('@') && /\b(oman|muscat|seeb|sohar|salalah|nizwa|sur|ibri|khuwair|qurum|ruwi|bousher|ghubrah|azaiba|mawaleh|uae|dubai|qatar|saudi|bahrain|kuwait|pakistan|india)\b/i.test(l))
  const location = place ? place.replace(/^(address|location|based in)\s*[:\-]?\s*/i, '').replace(/\+?\d[\d\s-]{7,15}\d/g, '').replace(/[|,•\s]+$/g, '').trim().slice(0, 80) : ''
  return { person: person.slice(0, 80), email, phone, location, highlights, years: years ? Number(years[1]) : null }
}

function count(re, text) {
  const g = new RegExp(re.source, 'gi')
  return (text.match(g) || []).length
}

function byKeywords(text, kind) {
  if (kind === 'portfolio') {
    const scored = PORTFOLIO_RULES.map(([re, niche]) => ({ niche, n: count(re, text) })).filter((x) => x.n).sort((a, b) => b.n - a.n)
    if (!scored.length) return null
    const niche = scored[0].niche
    const d = details(text, kind)
    return {
      ...d, headline: `${niche} company`,
      niche, summary: `The portfolio shows a company offering ${niche}.`,
      targets: AUDIENCES[niche].map(([type, why]) => ({ type, why })),
      how: 'keyword check',
    }
  }
  // the top of the resume (title and summary) counts five times: it says which job this resume is for
  const top = text.slice(0, 600)
  const scored = RESUME_RULES.map(([re, niche, targets]) => ({ niche, targets, n: count(re, text) + 5 * count(re, top) })).filter((x) => x.n).sort((a, b) => b.n - a.n)
  if (!scored.length) return null
  const targets = []
  for (const s of scored.slice(0, 3)) for (const [type, why] of s.targets) {
    if (targets.length < MAX_TYPES && !targets.some((t) => t.type === type)) targets.push({ type, why })
  }
  const d = details(text, kind)
  return {
    ...d, roles: rolesFromText(text), headline: `${scored[0].niche} professional${d.years ? ` with ${d.years} years of experience` : ''}`,
    niche: scored[0].niche,
    summary: `The resume shows ${scored.slice(0, 2).map((s) => s.niche).join(' and ')} experience.`,
    targets, how: 'keyword check',
  }
}

// Job titles a resume supports, by keywords (used when the AI gives none)
const ROLE_WORDS = [
  [/it support|help ?desk|service desk|desktop support/i, 'IT Support Specialist'],
  [/it operations|operations manag|isetc|it supervisor|it coordinator/i, 'IT Operations Manager'],
  [/network|cisco|ccna|switch|router/i, 'Network Engineer'],
  [/network|cisco|ccna/i, 'Network Administrator'],
  [/server|active directory|system admin|windows server/i, 'System Administrator'],
  [/infrastructure|data cent/i, 'IT Infrastructure Specialist'],
  [/business analy|requirements|process improvement/i, 'Business Analyst'],
  [/project manag|projects?\b/i, 'Project Manager'],
  [/program+e? manag|rollout|programs?\b/i, 'Program Manager'],
  [/train|instructor|teach|lecturer|netacad/i, 'IT Trainer'],
  [/web develop|next\.js|react|javascript|developer/i, 'Web Application Developer'],
  [/\bai\b|artificial intelligence|machine learning|\bllm|gpt|openai|groq|claude|gemini|langchain/i, 'AI Engineer'],
  [/\bai\b|artificial intelligence|\bllm|gpt|openai|groq|claude|agent/i, 'AI Developer'],
  [/ai.assisted|claude code|cursor|copilot|vibe cod/i, 'AI-Assisted Developer'],
  [/\brag\b|retrieval|vector|embedding|langchain|llamaindex/i, 'RAG / LLM Application Developer'],
  [/prompt/i, 'Prompt Engineer'],
  [/automation|agent|workflow|n8n|zapier|make\.com/i, 'AI Automation Specialist'],
  [/business develop|sales/i, 'Business Development Manager'],
]
export function rolesFromText(text) {
  const out = []
  for (const [re, title] of ROLE_WORDS) if (re.test(text) && !out.includes(title)) out.push(title)
  return out.slice(0, 14)
}

// ---------- AI (Groq) ----------
async function byAI(file, kind, country = 'OM') {
  const c = countryOf(country)
  const where = c.code === 'OM' ? 'Muscat, Oman' : `${c.name} (any city)`
  const key = process.env.GROQ_API_KEY
  if (!key) return null
  const list = BUYER_TYPES.join(', ')
  const ask = kind === 'resume'
    ? `This is a job seeker's resume. Work out the field this resume is written for (the niche) and which types of companies in ${where} would hire him. The title and summary at the top of the resume decide the niche: one person can have several resumes for different jobs (for example an AI developer resume and an IT operations resume), so if the top of this resume is about AI or software, the niche is AI or software even if older jobs were in IT operations. The headline and job titles must also follow the top of this resume.`
    : `This is a company's portfolio or profile. Work out what the company sells (the niche) and which types of companies in ${where} would buy from it.`
  const prompt = `${ask}
Choose up to ${MAX_TYPES} target types ONLY from this list, best first: ${list}.
Also pull out, using only what the ${kind} really says (never invent anything):
- "person": ${kind === 'resume' ? "the candidate's full name exactly as written, usually the first line at the very top. Never leave it empty if a name is written" : 'the company name exactly as written'}
- "headline": ${kind === 'resume' ? 'the title written under his name at the top of the resume if there is one (use it as written), otherwise his current or last job title, years of experience and the main employer where he gained it, e.g. "IT Operations professional with 17 years of experience at UTAS Muscat"' : 'what the company does in a few words'}
- "highlights": 3 or 4 short points (under 18 words each) a cover email should mention: ${kind === 'resume' ? 'key experience, skills, certifications, degree' : 'main services, past clients or projects, strengths'}
- "phone" and "email" if written in the file${kind === 'resume' ? `
- "roles": every job title this person can apply for, based on the titles he held and the work and skills in the resume, 6 to 12 short titles, e.g. "IT Support Specialist", "IT Operations Manager", "Network Engineer", "Business Analyst", "Project Manager", "Program Manager", "IT Trainer", "AI Engineer", "AI Developer", "AI-Assisted Developer", "RAG / LLM Application Developer", "Web Developer". Only titles the resume really supports` : ''}
- "location": the city and country written in the file, e.g. "Muscat, Oman" (empty if not written)${kind === 'resume' ? `
- "cvStyle": which country's resume style this file follows now, one of: American (USA), Canadian, UK, Irish, European (Europass), German, Australian, New Zealand, Gulf / Middle East, Indian / South Asian, Academic, Universal ATS, Unclear. Judge by title (Resume or CV), paper size, spelling, personal details (photo, date of birth, nationality, marital status), section names, declaration or references lines
- "cvType": the resume type in a few words, e.g. "Chronological, experienced professional", "Functional (skills based)", "Combination", "Fresh graduate"
- "fixes": up to 3 short points (under 14 words each) on what must change for employers in ${c.name}, e.g. "Remove date of birth and marital status"` : ''}
Answer with JSON only: {"niche":"short field name","summary":"one sentence about the ${kind}","person":"","headline":"","highlights":[""],"phone":"","email":"","location":"",${kind === 'resume' ? '"roles":[""],' : ''}${kind === 'resume' ? '"cvStyle":"","cvType":"","fixes":[""],' : ''}"targets":[{"type":"one from the list","why":"${kind === 'resume' ? 'what this company type needs that the candidate offers, as a phrase that follows the word needs, e.g. IT staff for networks and labs' : 'what this company type buys from it, as a short phrase, e.g. CCTV and network maintenance'}"}]}`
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
    const str = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n)
    return {
      niche: str(out.niche, 60) || 'General', summary: str(out.summary, 240), targets, how: 'AI',
      person: str(out.person, 80), headline: str(out.headline, 120),
      highlights: (Array.isArray(out.highlights) ? out.highlights : []).map((h) => str(h, 160)).filter(Boolean).slice(0, 4),
      phone: str(out.phone, 30), email: str(out.email, 80), location: str(out.location, 80),
      ...(kind === 'resume' ? {
        roles: (Array.isArray(out.roles) ? out.roles : []).map((r) => str(r, 60)).filter(Boolean).filter((r, i, a) => a.findIndex((x) => x.toLowerCase() === r.toLowerCase()) === i).slice(0, 14),
        cvStyle: str(out.cvStyle, 40), cvType: str(out.cvType, 60), forCountry: c.code,
        fixes: (Array.isArray(out.fixes) ? out.fixes : []).map((h) => str(h, 120)).filter(Boolean).slice(0, 3),
      } : {}),
    }
  } catch { return null } finally { clearTimeout(t) }
}

// The title written under the name at the top of a resume, e.g. "AI Developer | RAG | Web Applications"
export function titleFromTop(text) {
  const lines = String(text || '').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8)
  const name = nameFromTop(text)
  let i = name ? lines.findIndex((l) => l.toLowerCase().startsWith(name.toLowerCase())) : -1
  // the title can sit on the name line itself ("Kamran Zia Siddiquee | AI Developer") or on the next lines
  const own = i >= 0 ? lines[i].slice(name.length).replace(/^[\s|•·,:–—-]+/, '').trim() : ''
  if (own.length > 3 && !/@|\d{5,}/.test(own)) return own.slice(0, 160)
  for (const l of lines.slice(i + 1, i + 4)) {
    if (/@|https?:|www\.|\+?\d[\d\s-]{6,}/.test(l)) continue // contact lines
    if (l.length > 3) return l.slice(0, 160)
  }
  // no line breaks in the PDF text: the words after the name
  if (name && lines[0]) return lines[0].slice(lines[0].toLowerCase().indexOf(name.toLowerCase()) + name.length).split(/@|\+?\d{6,}|email|phone|mobile/i)[0].replace(/^[\s|•·,:–—-]+/, '').trim().slice(0, 120)
  return ''
}
const AI_TITLE = /\b(ai|a\.i\.|artificial intelligence|machine learning|ml|llm|llms|gen ?ai|generative|rag|prompt|agentic|agents?)\b/i
const AI_ROLES = ['AI Engineer', 'AI Developer', 'AI-Assisted Developer', 'RAG / LLM Application Developer', 'AI Automation Specialist', 'Prompt Engineer', 'Web Application Developer']
const AI_TARGETS = [
  ['offices', 'an AI developer to build tools and automate its work'], ['banks', 'AI developers for digital services and automation'],
  ['universities', 'AI developers for student services and research'], ['logistics', 'AI and automation for tracking and operations'],
  ['hospitals', 'AI tools for patient services and admin'], ['manpower and recruitment', 'AI tools for screening and matching candidates'],
  ['hotels', 'AI assistants for guest services'], ['oil and gas', 'AI and data tools for operations']].map(([type, why]) => ({ type, why }))
// If the title under the name is about AI, this is an AI resume, whatever older jobs say
function applyTitle(res, text) {
  const title = titleFromTop(text)
  if (!title || !res || res.error) return res
  res.title = title
  if (AI_TITLE.test(title)) {
    const wasAI = /\bai\b|artificial|machine learning|llm/i.test(res.niche || '')
    res.niche = 'AI development'
    res.headline = title
    res.roles = [...new Set([...AI_ROLES, ...(res.roles || []).filter((r) => AI_TITLE.test(r) || /develop|software|web/i.test(r))])].slice(0, 14)
    if (!wasAI) res.targets = AI_TARGETS
  }
  return res
}

export async function analyzeFile({ url, kind, country = 'OM' }) {
  const out = await analyzeFileInner({ url, kind, country })
  return out?._text && kind === 'resume' ? (({ _text, ...r }) => applyTitle(r, _text))(out) : (out && out._text !== undefined ? (({ _text, ...r }) => r)(out) : out)
}
async function analyzeFileInner({ url, kind, country = 'OM' }) {
  const file = await readFileText(url)
  if (file.kind === 'text' && file.text.replace(/\s/g, '').length < 40) {
    return { error: 'Could not read any text from this file (it may be a scanned image). Upload a PDF or Word file with text, or choose the companies yourself.' }
  }
  const ai = await byAI(file, kind, country)
  if (ai) {
    // the name, phone and location always come from the file itself when the AI missed them
    if (file.kind === 'text') {
      if (kind === 'resume' && !(ai.roles || []).length) ai.roles = rolesFromText(file.text)
      const d = details(file.text, kind)
      if (!ai.person && kind === 'resume') ai.person = d.person
      if (!ai.phone) ai.phone = d.phone
      if (!ai.location) ai.location = d.location
      ai._text = file.text
    }
    return ai
  }
  if (file.kind === 'image') {
    return { error: process.env.GROQ_API_KEY ? 'The AI could not read this photo. Try a PDF or Word file.' : 'Photos need the AI key (GROQ_API_KEY in Vercel) to be read. Upload a PDF or Word file, or choose the companies yourself.' }
  }
  const kw = byKeywords(file.text, kind)
  return kw ? { ...kw, _text: file.text } : { error: 'Could not tell the field from this file. Choose the companies yourself below.' }
}


// For one job title: which company types hire it most, chosen by AI from every company type (no fixed list per job)
export async function targetsForJob({ role, country = 'OM' }) {
  const key = process.env.GROQ_API_KEY
  const title = String(role || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (!key || !title) return null
  const c = countryOf(country)
  const prompt = `A job seeker wants work as "${title}" in ${c.code === 'OM' ? 'Oman' : c.name}.
From this list of company types, choose the ${MAX_TYPES} that most often hire a ${title}, the most likely first. Any type is allowed (schools, hotels, banks, anything), judge only by who needs this job: ${BUYER_TYPES.join(', ')}.
Answer with JSON only: {"targets":[{"type":"one from the list","why":"what this company type needs, as a phrase after the word needs, e.g. a program manager to run its IT projects"}]}`
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 25000)
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages: [{ role: 'user', content: prompt }], temperature: 0.2, response_format: { type: 'json_object' } }),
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
    return targets.length ? targets : null
  } catch { return null } finally { clearTimeout(t) }
}
