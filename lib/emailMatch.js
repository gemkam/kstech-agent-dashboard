// Does this email belong to this company? Compares the email's domain with the company's
// name (words, initials) and website. Used to stop one company's email going to another.
const FREE = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|aol|proton|protonmail|zoho|gmx|mail|omantel|ymail)\./i
const COMMON = new Set(['the', 'and', 'for', 'of', 'llc', 'saoc', 'saog', 'spc', 'co', 'company', 'group', 'services', 'service', 'trading',
  'school', 'schools', 'international', 'private', 'national', 'college', 'university', 'higher', 'education', 'educational',
  'centre', 'center', 'institute', 'academy', 'muscat', 'oman', 'omani', 'hospital', 'clinic', 'medical', 'hotel', 'bank',
  'by', 'al', 'el', 'new', 'global', 'middle', 'east', 'gulf', 'arabia', 'technology', 'technologies', 'solutions',
  'manpower', 'recruitment', 'recruitments', 'energy', 'power', 'construction', 'constructions', 'contracting', 'engineering',
  'design', 'hotels', 'suites', 'oil', 'tools', 'gas', 'petroleum', 'islamic', 'branch', 'head', 'office', 'hospitals',
  'healthcare', 'specialized', 'distance', 'logistics', 'logistic', 'relocation', 'movers', 'shipping', 'freight', 'transport', 'cargo', 'travel', 'tours', 'holding', 'holdings', 'enterprises', 'industries',
  // business-type words: a shared word like "dental" does not make two companies the same
  'dental', 'dentist', 'dentistry', 'health', 'care', 'polyclinic', 'pharmacy', 'furniture', 'furnishing', 'furnishings', 'store', 'stores',
  'market', 'supermarket', 'hypermarket', 'mall', 'restaurant', 'cafe', 'coffee', 'shop', 'shops', 'garage', 'motors', 'auto', 'cars',
  'rent', 'real', 'estate', 'properties', 'property', 'station', 'doctor', 'doctors', 'star', 'stars', 'shining', 'capital', 'royal'])
// sample or made-up addresses copied from templates
const FAKE = /^(jane|john|doe|jane\.doe|john\.doe|test|example|name|yourname|your\.name|user|email|sample|abc|xyz|muscat|oman)[0-9]*@/i

// Cleans copy-paste junk like "u003e" (an escaped >) from the start of an address
export function cleanEmail(email) {
  return String(email || '').trim().toLowerCase().replace(/^(u003e|u003c|%3e|&gt;|>)+/, '')
}

function words(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9\s()&-]/g, ' ').split(/[\s()&-]+/).filter(Boolean)
}

// 'ok' (domain matches), 'free' (gmail etc., cannot tell), 'mismatch' (looks like another company), 'unknown'
// 'fake' (sample address like jane.doe@)
export function emailMatch(email, name, website) {
  const e = cleanEmail(email)
  const domain = e.split('@')[1]
  if (!domain) return 'unknown'
  if (FAKE.test(e) || /\bdoe\b/.test(e.split('@')[0])) return 'fake'
  if (FREE.test(domain)) {
    // a free mailbox is fine when it carries the company's own name, e.g. nooranirecruitments@gmail.com
    const local = e.split('@')[0].replace(/[^a-z0-9]/g, '')
    const strong = words(name).filter((w) => w.length > 3 && !COMMON.has(w))
    return strong.some((w) => local.includes(w)) ? 'ok' : 'free'
  }
  const host = String(website || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]
  if (host && (domain === host || domain.endsWith('.' + host) || host.endsWith('.' + domain))) return 'ok'
  const label = domain.split('.')[0].replace(/[^a-z0-9]/g, '')
  if (label.length < 2) return 'unknown'
  const all = words(name)
  const strong = all.filter((w) => w.length > 2 && !COMMON.has(w))
  const initials = all.filter((w) => !['the', 'and', 'of', 'by', 'for', 'al', 'llc', 'l.l.c', 'saoc', 'saog', 'spc', 'co', 'wll'].includes(w) && /^[a-z]/.test(w)).map((w) => w[0]).join('')
  // close to the company's own website name, e.g. cadoil.com for cad-oiltools.com
  const hostLabel = host.split('.')[0].replace(/[^a-z0-9]/g, '')
  if (hostLabel.length >= 4 && label.length >= 4 && (hostLabel.includes(label) || label.includes(hostLabel))) return 'ok'
  const joined = all.join('')
  if (strong.some((w) => label.includes(w) || (w.length >= 4 && w.includes(label)))) return 'ok'
  if (initials.length >= 2 && (initials.startsWith(label) || label.startsWith(initials))) return 'ok'
  if (label.length >= 5 && joined.includes(label)) return 'ok'
  return 'mismatch'
}
