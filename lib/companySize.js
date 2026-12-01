// Estimate a business's size (micro / small / medium / large) from what the free listings show.
// Oman's official sizes (ASMED): micro 1-10 staff, small 11-50, medium 51-150, large above that.
// Listings never show staff numbers, so this is an estimate from signals:
// company name, business type, chain brand, number of branches found, reviews, website and email.
// Works in the browser and on the server (no keys, no network).

export const SIZE_LABEL = { micro: 'Micro', small: 'Small', medium: 'Medium', large: 'Large' }
export const SIZE_STAFF = { micro: '1-10 staff', small: '11-50 staff', medium: '51-150 staff', large: '150+ staff' }
// Portfolio emails go only to these sizes (they usually have no IT department)
export const PORTFOLIO_SIZES = ['micro', 'small']

const RANK = { micro: 0, small: 1, medium: 2, large: 3 }

// Legal forms and words used by big companies and government bodies
const BIG_NAME = /\b(s\.?a\.?o\.?g|s\.?a\.?o\.?c|saog|saoc|holding|holdings|group|corporation|corp|ministry|authority|municipality|royal|sultan qaboos|university|petroleum|refinery|national|international bank)\b/i

// Well known large companies and chains in Oman
const BIG_BRANDS = [
  'lulu', 'carrefour', 'nesto', 'sultan center', 'spar', 'al meera', 'hyper',
  'bank muscat', 'bankmuscat', 'sohar international', 'national bank of oman', 'nbo', 'bank dhofar', 'ahli bank', 'oman arab bank', 'hsbc', 'bank nizwa', 'alizz', 'standard chartered', 'qnb', 'habib bank', 'bank of baroda', 'state bank of india',
  'omantel', 'ooredoo', 'vodafone', 'pdo', 'petroleum development', 'oq ', 'shell', 'omanoil', 'oman oil', 'al maha', 'bp ',
  'hilton', 'marriott', 'sheraton', 'intercontinental', 'crowne plaza', 'radisson', 'novotel', 'ibis', 'kempinski', 'shangri', 'ritz', 'four seasons', 'jw ', 'westin', 'holiday inn', 'park inn', 'mercure', 'grand hyatt', 'hyatt', 'alila', 'anantara', 'chedi', 'millennium', 'swiss-belhotel', 'w muscat', 'the st. regis',
  'kfc', "mcdonald", 'burger king', 'starbucks', 'costa coffee', 'tim hortons', 'pizza hut', 'domino', 'subway', 'hardee', 'papa john', 'caribou', 'dunkin', 'krispy kreme', 'baskin',
  'muscat pharmacy', 'aster', 'kims', 'starcare', 'burjeel', 'badr al samaa', 'nmc', 'hatat polyclinic', 'muscat private hospital', 'apollo',
  'bahwan', 'zubair', 'khimji', 'mazroui', 'towell', 'al jazeera', 'saud bahwan', 'suhail bahwan', 'al ansari', 'galfar', 'larsen', 'l&t', 'renaissance services', 'oman airports', 'oman air', 'salam air', 'asyad', 'oman post', 'nama ', 'dhl', 'aramex', 'fedex',
  'toyota', 'nissan', 'hyundai', 'kia ', 'honda', 'lexus', 'mercedes', 'bmw', 'ford', 'chevrolet', 'mitsubishi',
  'british school', 'american international school', 'abq', 'indian school muscat', 'pakistan school muscat', 'sultan\'s school', 'tais', 'muscat college', 'middle east college', 'gutech', 'national university', 'sohar university', 'dhofar university', 'utas', 'squ',
]

const BRAND_RES = BIG_BRANDS.map((w) => new RegExp(`(^|[^a-z])${w.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`))

// Default size by the type of business (how big this kind of business usually is in Muscat)
const TYPE_SIZE = [
  [/bank|embass|consulat|universit|oil and gas|petroleum|airport|ministry|government/i, 'large'],
  [/hospital/i, 'medium'],
  [/hotel|resort/i, 'medium'],
  [/supermarket|hypermarket/i, 'small'],
  [/construction|contracting|manpower|recruitment|logistics|car business|showroom/i, 'small'],
  [/school|college|training|clinic|office|real estate|travel|rent a car|event|furniture|printing|signage|catering|pest|cleaning|facility/i, 'small'],
  [/cafe|coffee|restaurant|bakery|juice|pharmac|shop|store|salon|barber|garage|repair|tailor|laundry|grocery|mini ?market/i, 'micro'],
]

const FREE_MAIL = /@(gmail|hotmail|yahoo|outlook|live|icloud|aol|ymail|msn)\./i
const nameKey = (s) => String(s || '').toLowerCase().replace(/\b(llc|l\.l\.c|spc|co|company|est|establishment|trading|branch)\b/g, '').replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim()

// How many listings in the same search share this name (branches of one chain)
function branchCount(b, list) {
  if (!Array.isArray(list) || !list.length) return 1
  const k = nameKey(b.name)
  if (!k || k.length < 4) return 1
  return list.filter((x) => nameKey(x.name) === k).length
}

const up = (size, to) => (RANK[to] > RANK[size] ? to : size)
const down = (size, to) => (RANK[to] < RANK[size] ? to : size)

export function estimateSize(b, list = []) {
  const name = String(b?.name || '')
  const lower = ` ${name.toLowerCase()} `
  const type = `${b?.target || ''} ${b?.type || ''} ${b?.typeKey || ''}`
  const tags = b?.tags || {}
  const why = []

  // 1. start from the business type
  let size = 'small'
  for (const [re, s] of TYPE_SIZE) { if (re.test(type)) { size = s; why.push(`this type of business is usually ${s}`); break } }

  // 2. strong signs of a big company
  const brand = BRAND_RES.find((re) => re.test(lower))
  if (brand) { size = 'large'; why.push('well known big company or chain') }
  else if (BIG_NAME.test(name)) { size = up(size, 'large'); why.push('name shows a big company (group, holding, SAOG or government)') }
  if (tags.brand || tags['brand:wikidata'] || tags.operator && /\b(group|holding|saog|ministry)\b/i.test(tags.operator)) { size = up(size, 'medium'); why.push('listed as part of a brand or chain') }

  const branches = branchCount(b, list)
  if (branches >= 4) { size = up(size, 'large'); why.push(`${branches} branches found`) }
  else if (branches >= 2) { size = up(size, 'medium'); why.push(`${branches} branches found`) }

  const reviews = Number(b?.reviews) || 0
  if (reviews >= 1500) { size = up(size, 'large'); why.push(`${reviews} Google reviews`) }
  else if (reviews >= 500) { size = up(size, 'medium'); why.push(`${reviews} Google reviews`) }

  // 3. signs of a small business (only when nothing above said big)
  const bigSign = brand || BIG_NAME.test(name) || branches >= 2 || reviews >= 500
  if (!bigSign) {
    if (b?.email && FREE_MAIL.test(b.email)) { size = down(size, 'micro'); why.push('uses a free email (Gmail, Hotmail)') }
    if (!b?.website) { size = down(size, RANK[size] >= RANK.medium ? 'small' : size); why.push('no website listed') }
    if (b?.reviews != null && reviews < 30 && size === 'small' && !/school|college|construction|manpower|logistics/i.test(type)) { size = 'micro'; why.push(`only ${reviews} Google reviews`) }
  }

  return { size, label: SIZE_LABEL[size], staff: SIZE_STAFF[size], why: why.slice(0, 3).join(', ') || 'no clear signs, small by default' }
}

// true when a portfolio email may go to this business (micro or small only)
export function fitsPortfolio(b, list = []) {
  return PORTFOLIO_SIZES.includes(estimateSize(b, list).size)
}
