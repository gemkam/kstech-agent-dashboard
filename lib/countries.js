// Every country for the search dropdown: [code, name, phone code, capital].
// The agent searches inside the country picked. Oman is the default.
const RAW = [
  ['AF', 'Afghanistan', '93', 'Kabul'], ['AL', 'Albania', '355', 'Tirana'], ['DZ', 'Algeria', '213', 'Algiers'],
  ['AD', 'Andorra', '376', 'Andorra la Vella'], ['AO', 'Angola', '244', 'Luanda'], ['AG', 'Antigua and Barbuda', '1', "St. John's"],
  ['AR', 'Argentina', '54', 'Buenos Aires'], ['AM', 'Armenia', '374', 'Yerevan'], ['AU', 'Australia', '61', 'Sydney'],
  ['AT', 'Austria', '43', 'Vienna'], ['AZ', 'Azerbaijan', '994', 'Baku'], ['BS', 'Bahamas', '1', 'Nassau'],
  ['BH', 'Bahrain', '973', 'Manama'], ['BD', 'Bangladesh', '880', 'Dhaka'], ['BB', 'Barbados', '1', 'Bridgetown'],
  ['BY', 'Belarus', '375', 'Minsk'], ['BE', 'Belgium', '32', 'Brussels'], ['BZ', 'Belize', '501', 'Belize City'],
  ['BJ', 'Benin', '229', 'Cotonou'], ['BT', 'Bhutan', '975', 'Thimphu'], ['BO', 'Bolivia', '591', 'La Paz'],
  ['BA', 'Bosnia and Herzegovina', '387', 'Sarajevo'], ['BW', 'Botswana', '267', 'Gaborone'], ['BR', 'Brazil', '55', 'Sao Paulo'],
  ['BN', 'Brunei', '673', 'Bandar Seri Begawan'], ['BG', 'Bulgaria', '359', 'Sofia'], ['BF', 'Burkina Faso', '226', 'Ouagadougou'],
  ['BI', 'Burundi', '257', 'Bujumbura'], ['CV', 'Cabo Verde', '238', 'Praia'], ['KH', 'Cambodia', '855', 'Phnom Penh'],
  ['CM', 'Cameroon', '237', 'Douala'], ['CA', 'Canada', '1', 'Toronto'], ['CF', 'Central African Republic', '236', 'Bangui'],
  ['TD', 'Chad', '235', "N'Djamena"], ['CL', 'Chile', '56', 'Santiago'], ['CN', 'China', '86', 'Shanghai'],
  ['CO', 'Colombia', '57', 'Bogota'], ['KM', 'Comoros', '269', 'Moroni'], ['CG', 'Congo', '242', 'Brazzaville'],
  ['CD', 'Congo (DR)', '243', 'Kinshasa'], ['CR', 'Costa Rica', '506', 'San Jose'], ['CI', "Cote d'Ivoire", '225', 'Abidjan'],
  ['HR', 'Croatia', '385', 'Zagreb'], ['CU', 'Cuba', '53', 'Havana'], ['CY', 'Cyprus', '357', 'Nicosia'],
  ['CZ', 'Czech Republic', '420', 'Prague'], ['DK', 'Denmark', '45', 'Copenhagen'], ['DJ', 'Djibouti', '253', 'Djibouti'],
  ['DM', 'Dominica', '1', 'Roseau'], ['DO', 'Dominican Republic', '1', 'Santo Domingo'], ['EC', 'Ecuador', '593', 'Quito'],
  ['EG', 'Egypt', '20', 'Cairo'], ['SV', 'El Salvador', '503', 'San Salvador'], ['GQ', 'Equatorial Guinea', '240', 'Malabo'],
  ['ER', 'Eritrea', '291', 'Asmara'], ['EE', 'Estonia', '372', 'Tallinn'], ['SZ', 'Eswatini', '268', 'Mbabane'],
  ['ET', 'Ethiopia', '251', 'Addis Ababa'], ['FJ', 'Fiji', '679', 'Suva'], ['FI', 'Finland', '358', 'Helsinki'],
  ['FR', 'France', '33', 'Paris'], ['GA', 'Gabon', '241', 'Libreville'], ['GM', 'Gambia', '220', 'Banjul'],
  ['GE', 'Georgia', '995', 'Tbilisi'], ['DE', 'Germany', '49', 'Berlin'], ['GH', 'Ghana', '233', 'Accra'],
  ['GR', 'Greece', '30', 'Athens'], ['GD', 'Grenada', '1', "St. George's"], ['GT', 'Guatemala', '502', 'Guatemala City'],
  ['GN', 'Guinea', '224', 'Conakry'], ['GW', 'Guinea-Bissau', '245', 'Bissau'], ['GY', 'Guyana', '592', 'Georgetown'],
  ['HT', 'Haiti', '509', 'Port-au-Prince'], ['HN', 'Honduras', '504', 'Tegucigalpa'], ['HK', 'Hong Kong', '852', 'Hong Kong'],
  ['HU', 'Hungary', '36', 'Budapest'], ['IS', 'Iceland', '354', 'Reykjavik'], ['IN', 'India', '91', 'Mumbai'],
  ['ID', 'Indonesia', '62', 'Jakarta'], ['IR', 'Iran', '98', 'Tehran'], ['IQ', 'Iraq', '964', 'Baghdad'],
  ['IE', 'Ireland', '353', 'Dublin'], ['IT', 'Italy', '39', 'Milan'], ['JM', 'Jamaica', '1', 'Kingston'],
  ['JP', 'Japan', '81', 'Tokyo'], ['JO', 'Jordan', '962', 'Amman'], ['KZ', 'Kazakhstan', '7', 'Almaty'],
  ['KE', 'Kenya', '254', 'Nairobi'], ['KI', 'Kiribati', '686', 'Tarawa'], ['KW', 'Kuwait', '965', 'Kuwait City'],
  ['KG', 'Kyrgyzstan', '996', 'Bishkek'], ['LA', 'Laos', '856', 'Vientiane'], ['LV', 'Latvia', '371', 'Riga'],
  ['LB', 'Lebanon', '961', 'Beirut'], ['LS', 'Lesotho', '266', 'Maseru'], ['LR', 'Liberia', '231', 'Monrovia'],
  ['LY', 'Libya', '218', 'Tripoli'], ['LI', 'Liechtenstein', '423', 'Vaduz'], ['LT', 'Lithuania', '370', 'Vilnius'],
  ['LU', 'Luxembourg', '352', 'Luxembourg'], ['MO', 'Macau', '853', 'Macau'], ['MG', 'Madagascar', '261', 'Antananarivo'],
  ['MW', 'Malawi', '265', 'Lilongwe'], ['MY', 'Malaysia', '60', 'Kuala Lumpur'], ['MV', 'Maldives', '960', 'Male'],
  ['ML', 'Mali', '223', 'Bamako'], ['MT', 'Malta', '356', 'Valletta'], ['MH', 'Marshall Islands', '692', 'Majuro'],
  ['MR', 'Mauritania', '222', 'Nouakchott'], ['MU', 'Mauritius', '230', 'Port Louis'], ['MX', 'Mexico', '52', 'Mexico City'],
  ['FM', 'Micronesia', '691', 'Palikir'], ['MD', 'Moldova', '373', 'Chisinau'], ['MC', 'Monaco', '377', 'Monaco'],
  ['MN', 'Mongolia', '976', 'Ulaanbaatar'], ['ME', 'Montenegro', '382', 'Podgorica'], ['MA', 'Morocco', '212', 'Casablanca'],
  ['MZ', 'Mozambique', '258', 'Maputo'], ['MM', 'Myanmar', '95', 'Yangon'], ['NA', 'Namibia', '264', 'Windhoek'],
  ['NR', 'Nauru', '674', 'Yaren'], ['NP', 'Nepal', '977', 'Kathmandu'], ['NL', 'Netherlands', '31', 'Amsterdam'],
  ['NZ', 'New Zealand', '64', 'Auckland'], ['NI', 'Nicaragua', '505', 'Managua'], ['NE', 'Niger', '227', 'Niamey'],
  ['NG', 'Nigeria', '234', 'Lagos'], ['KP', 'North Korea', '850', 'Pyongyang'], ['MK', 'North Macedonia', '389', 'Skopje'],
  ['NO', 'Norway', '47', 'Oslo'], ['OM', 'Oman', '968', 'Muscat'], ['PK', 'Pakistan', '92', 'Karachi'],
  ['PW', 'Palau', '680', 'Koror'], ['PS', 'Palestine', '970', 'Ramallah'], ['PA', 'Panama', '507', 'Panama City'],
  ['PG', 'Papua New Guinea', '675', 'Port Moresby'], ['PY', 'Paraguay', '595', 'Asuncion'], ['PE', 'Peru', '51', 'Lima'],
  ['PH', 'Philippines', '63', 'Manila'], ['PL', 'Poland', '48', 'Warsaw'], ['PT', 'Portugal', '351', 'Lisbon'],
  ['QA', 'Qatar', '974', 'Doha'], ['RO', 'Romania', '40', 'Bucharest'], ['RU', 'Russia', '7', 'Moscow'],
  ['RW', 'Rwanda', '250', 'Kigali'], ['KN', 'Saint Kitts and Nevis', '1', 'Basseterre'], ['LC', 'Saint Lucia', '1', 'Castries'],
  ['VC', 'Saint Vincent and the Grenadines', '1', 'Kingstown'], ['WS', 'Samoa', '685', 'Apia'], ['SM', 'San Marino', '378', 'San Marino'],
  ['ST', 'Sao Tome and Principe', '239', 'Sao Tome'], ['SA', 'Saudi Arabia', '966', 'Riyadh'], ['SN', 'Senegal', '221', 'Dakar'],
  ['RS', 'Serbia', '381', 'Belgrade'], ['SC', 'Seychelles', '248', 'Victoria'], ['SL', 'Sierra Leone', '232', 'Freetown'],
  ['SG', 'Singapore', '65', 'Singapore'], ['SK', 'Slovakia', '421', 'Bratislava'], ['SI', 'Slovenia', '386', 'Ljubljana'],
  ['SB', 'Solomon Islands', '677', 'Honiara'], ['SO', 'Somalia', '252', 'Mogadishu'], ['ZA', 'South Africa', '27', 'Johannesburg'],
  ['KR', 'South Korea', '82', 'Seoul'], ['SS', 'South Sudan', '211', 'Juba'], ['ES', 'Spain', '34', 'Madrid'],
  ['LK', 'Sri Lanka', '94', 'Colombo'], ['SD', 'Sudan', '249', 'Khartoum'], ['SR', 'Suriname', '597', 'Paramaribo'],
  ['SE', 'Sweden', '46', 'Stockholm'], ['CH', 'Switzerland', '41', 'Zurich'], ['SY', 'Syria', '963', 'Damascus'],
  ['TW', 'Taiwan', '886', 'Taipei'], ['TJ', 'Tajikistan', '992', 'Dushanbe'], ['TZ', 'Tanzania', '255', 'Dar es Salaam'],
  ['TH', 'Thailand', '66', 'Bangkok'], ['TL', 'Timor-Leste', '670', 'Dili'], ['TG', 'Togo', '228', 'Lome'],
  ['TO', 'Tonga', '676', "Nuku'alofa"], ['TT', 'Trinidad and Tobago', '1', 'Port of Spain'], ['TN', 'Tunisia', '216', 'Tunis'],
  ['TR', 'Turkey', '90', 'Istanbul'], ['TM', 'Turkmenistan', '993', 'Ashgabat'], ['TV', 'Tuvalu', '688', 'Funafuti'],
  ['UG', 'Uganda', '256', 'Kampala'], ['UA', 'Ukraine', '380', 'Kyiv'], ['AE', 'United Arab Emirates', '971', 'Dubai'],
  ['GB', 'United Kingdom', '44', 'London'], ['US', 'United States', '1', 'New York'], ['UY', 'Uruguay', '598', 'Montevideo'],
  ['UZ', 'Uzbekistan', '998', 'Tashkent'], ['VU', 'Vanuatu', '678', 'Port Vila'], ['VA', 'Vatican City', '39', 'Vatican City'],
  ['VE', 'Venezuela', '58', 'Caracas'], ['VN', 'Vietnam', '84', 'Ho Chi Minh City'], ['YE', 'Yemen', '967', 'Sanaa'],
  ['ZM', 'Zambia', '260', 'Lusaka'], ['ZW', 'Zimbabwe', '263', 'Harare'],
]

// alphabetical, as shown in the dropdown
export const COUNTRIES = RAW.map(([code, name, dial, city]) => ({ code, name, dial, city }))
  .sort((a, b) => a.name.localeCompare(b.name))

export const DEFAULT_COUNTRY = 'OM'
export const countryOf = (code) => COUNTRIES.find((c) => c.code === String(code || '').toUpperCase()) || COUNTRIES.find((c) => c.code === DEFAULT_COUNTRY)

// Which CV format employers in each country expect (ids from lib/cv/formats.js, copied from the cv-converter app)
const EUROPASS = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'GR', 'HU', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'IS', 'LI']
const GULF = ['OM', 'AE', 'SA', 'QA', 'KW', 'BH', 'JO', 'LB', 'EG', 'IQ', 'YE']
const SOUTH_ASIA = ['IN', 'PK', 'BD', 'LK', 'NP', 'BT', 'MV']
export function cvFormatFor(code) {
  const c = String(code || '').toUpperCase()
  if (c === 'US') return 'us'
  if (c === 'CA') return 'canada'
  if (c === 'GB') return 'uk'
  if (c === 'IE') return 'ireland'
  if (['DE', 'CH'].includes(c)) return 'germany'
  if (c === 'AU') return 'australia'
  if (c === 'NZ') return 'newzealand'
  if (GULF.includes(c)) return 'gulf'
  if (SOUTH_ASIA.includes(c)) return 'india'
  if (EUROPASS.includes(c)) return 'europass'
  return 'universal'
}

// A phone number belongs to this country? No number, or a local number without a code, is kept.
export function phoneInCountry(phone, code) {
  const first = String(phone || '').split(/[;,/|]| or /i)[0].trim()
  if (!first) return true
  const d = first.replace(/[^\d+]/g, '')
  if (!d) return true
  const dial = countryOf(code).dial
  if (d.startsWith('+')) return d.startsWith('+' + dial)
  if (d.startsWith('00')) return d.startsWith('00' + dial)
  return true
}


// Job search: countries where companies mostly hire through online portals and ATS systems
// and rarely answer a CV sent by email. Everywhere else, emailing a CV directly is common and gets read.
export const PORTAL_ONLY = ['US', 'CA', 'AU', 'NZ', 'GB', 'DE', 'NL', 'BE', 'LU', 'FR', 'CH', 'AT', 'SE', 'NO', 'DK', 'FI', 'IS', 'JP', 'KR', 'SG']
export const directApply = (code) => !PORTAL_ONLY.includes(String(code || '').toUpperCase())
// Oman and the Gulf first, then the rest A to Z
const FIRST = ['OM', 'AE', 'SA', 'QA', 'BH', 'KW']
export const DIRECT_COUNTRIES = [...FIRST.map((c) => COUNTRIES.find((x) => x.code === c)).filter(Boolean), ...COUNTRIES.filter((c) => !FIRST.includes(c.code) && directApply(c.code))]
export const PORTAL_COUNTRIES = COUNTRIES.filter((c) => !directApply(c.code))
