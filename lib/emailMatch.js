// Does this email belong to this company? Compares the email's domain with the company's
// name (words, initials) and website. Used to stop one company's email going to another.
const FREE = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|aol|proton|protonmail|zoho|gmx|mail|omantel|ymail)\./i
const COMMON = new Set(['the', 'and', 'for', 'of', 'llc', 'saoc', 'saog', 'spc', 'co', 'company', 'group', 'services', 'service', 'trading',
  'school', 'schools', 'international', 'private', 'national', 'college', 'university', 'higher', 'education', 'educational',
  'centre', 'center', 'institute', 'academy', 'muscat', 'oman', 'omani', 'hospital', 'clinic', 'medical', 'hotel', 'bank',
  'by', 'al', 'el', 'new', 'global', 'middle', 'east', 'gulf', 'arabia', 'technology', 'technologies', 'solutions'])

function words(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9\s()&-]/g, ' ').split(/[\s()&-]+/).filter(Boolean)
}

// 'ok' (domain matches), 'free' (gmail etc., cannot tell), 'mismatch' (looks like another company), 'unknown'
export function emailMatch(email, name, website) {
  const domain = String(email || '').toLowerCase().split('@')[1]
  if (!domain) return 'unknown'
  if (FREE.test(domain)) return 'free'
  const host = String(website || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]
  if (host && (domain === host || domain.endsWith('.' + host) || host.endsWith('.' + domain))) return 'ok'
  const label = domain.split('.')[0].replace(/[^a-z0-9]/g, '')
  if (label.length < 2) return 'unknown'
  const all = words(name)
  const strong = all.filter((w) => w.length > 2 && !COMMON.has(w))
  const initials = all.filter((w) => !['the', 'and', 'of', 'by', 'for', 'al'].includes(w)).map((w) => w[0]).join('')
  const joined = all.join('')
  if (strong.some((w) => label.includes(w) || (w.length >= 4 && w.includes(label)))) return 'ok'
  if (initials.length >= 2 && (initials.startsWith(label) || label.startsWith(initials))) return 'ok'
  if (label.length >= 5 && joined.includes(label)) return 'ok'
  return 'mismatch'
}
