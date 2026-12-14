// Size/variant helpers shared by the storefront, the admin panel and the
// ResellerHub merge. No browser or Node APIs, so the Vercel functions can use
// the same rules as the client.

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'

/** Bengali digits → English digits, so "৫০" and "50" match the same pattern. */
export const toEnglishDigits = (value) =>
  String(value ?? '').replace(/[০-৯]/g, (digit) => String(BN_DIGITS.indexOf(digit)))

// Only clothing-like products get an automatic size list. Parsing every product
// would turn things like "120 cm" or "50×75mm" into fake sizes. Bengali words
// are matched separately because \b does not work on non-Latin script.
const CLOTHING_WORDS = [
  'hoodie', 'jacket', 'abaya', 'borka', 'borqa', 'burqa', 'shirt', 't-?shirt',
  'tee', 'pant', 'trouser', 'dress', 'kimono', 'koti', 'sweatshirt', 'sweater',
  'cardigan', 'saree', 'shari', 'kurti', 'kamiz', 'kameez', 'kamej', 'pajama',
  'legging', 'blouse', 'skirt', 'frock', 'gown', 'coat', 'romper', 'jumpsuit',
  'shoes?', 'sandal', 'sneaker', 'loafer', 'socks?', 'vest', 'bangle', 'kada',
  'belts?',
]
const CLOTHING_BN = [
  'হুডি', 'জ্যাকেট', 'সোয়েটশার্ট', 'শার্ট', 'প্যান্ট', 'ট্রাউজার', 'ড্রেস',
  'আবায়া', 'বোরকা', 'বুরকা', 'গাউন', 'ফ্রক', 'স্কার্ট', 'শাড়ি', 'শারি',
  'কুর্তি', 'কামিজ', 'পাজামা', 'লেহেঙ্গা', 'লেগিং', 'ব্লাউজ', 'কোট', 'রম্পার',
  'জাম্পসুট', 'চুড়ি', 'কাড়া', 'জুতা', 'স্যান্ডেল', 'স্নিকার', 'লফার', 'মোজা',
  'বেল্ট',
]
const CLOTHING_RE = new RegExp(
  `(?:\\b(?:${CLOTHING_WORDS.join('|')})\\b)|(?:${CLOTHING_BN.join('|')})`,
  'i'
)

// "2XL" and "XXL" are the same supplier size, so they must not both appear.
const LETTER_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL']
const LETTER_ALT = 'XXS|XS|XXL|XL|2XL|3XL|4XL|5XL|S|M|L'
const LETTER_ANY_RE = new RegExp(`\\b(?:${LETTER_ALT})\\b`, 'i')
const LETTER_TOKEN_RE = new RegExp(`\\b(?:${LETTER_ALT})\\b`, 'gi')

const unique = (items) => [...new Set(items)]

const canonicalLetter = (token) => {
  const upper = String(token || '').toUpperCase()
  return upper === '2XL' ? 'XXL' : upper
}

const sortLetters = (letters) => {
  const present = new Set(letters.map(canonicalLetter))
  return LETTER_ORDER.filter((size) => present.has(size)).slice(0, 12)
}

/**
 * Splits a line into runs of numbers that are separated only by punctuation or
 * units. "50, 52, 54" is one run, while "27 | Chest - 38" is two runs, so
 * measurement tables never turn into fake sizes.
 */
const numericRuns = (line) => {
  const runs = []
  let run = []
  for (const match of line.matchAll(/\d{1,3}(?:\.\d+)?/g)) {
    const token = {
      value: Number(match[0]),
      index: match.index,
      end: match.index + match[0].length,
    }
    if (run.length === 0) {
      run.push(token)
      continue
    }
    const gap = line.slice(run[run.length - 1].end, token.index)
    const cleanGap = /^[\s,،/\-–—'"|]*$/.test(gap)
    const unitGap = /^(?:\s*(?:inch(?:es)?|in|cm|সেমি|ইঞ্চি|ইঞ্চ)\s*[,،/\-–—|]?\s*)+$/i.test(gap)
    const joinGap = /^(?:\s*(?:এবং|and|or|বা)\s*)+$/i.test(gap)
    if (cleanGap || unitGap || joinGap) run.push(token)
    else {
      runs.push(run)
      run = [token]
    }
  }
  if (run.length > 0) runs.push(run)
  return runs
}

/** Bangle/kada sizes: "উপলব্ধ সাইজ: ২.৪, ২.৬, ২.৮, ২.১০" or "২৪, ২৬, ২৮". */
const bangleSizes = (text, english) => {
  if (!/(?:চুড়ি|কাড়া|bangle|kada)/i.test(text)) return []
  for (const line of english.split('\n')) {
    if (!/(?:সাইজ|size)/i.test(line)) continue
    const after = line.split(/(?:সাইজ|size)\s*(?:গাইড|chart|guide|options?)?\s*[:：\-–—]?/i)
    const tokens = after
      .slice(1)
      .join(' ')
      .split(/[,،/]|এবং|\band\b|[-–—]/)
      .map((token) => token.replace(/^[^0-9]+/, '').replace(/\(.*$/, '').trim())
      .filter(Boolean)
    const values = tokens.filter(
      (token) => /^2\.\d{1,2}$/.test(token) || /^2[0-9]$/.test(token)
    )
    if (values.length >= 2) return unique(values).slice(0, 12)
  }
  return []
}

/** Abaya/borka length sizes written on one line: "লং সাইজ: ৫০, ৫২, ৫৪, ৫৬". */
const lengthLineSizes = (english) => {
  const values = []
  for (const line of english.split('\n')) {
    if (!/(?:লং\s*সাইজ|long\s*size|length|লম্বা)/i.test(line)) continue
    for (const run of numericRuns(line)) {
      const numbers = run.map((token) => token.value)
      if (numbers.length < 3) continue
      if (numbers.every((value) => value >= 40 && value <= 70)) values.push(...numbers)
    }
  }
  return unique(values).slice(0, 12).map(String)
}

/**
 * Length sizes written one per line:
 *   লং সাইজ (Length):
 *   ৫০
 *   ৫২
 */
const lengthColumnSizes = (english) => {
  const lines = english.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!/(?:লং\s*সাইজ|long\s*size|length|লম্বা)/i.test(lines[i])) continue
    const values = []
    let blanks = 0
    for (let j = i + 1; j < Math.min(lines.length, i + 16); j += 1) {
      const line = lines[j].trim()
      if (!line) {
        blanks += 1
        if (values.length === 0 && blanks > 4) break
        continue
      }
      const match = line.match(/^(\d{2})\s*(?:["'”]|inch(?:es)?|in|cm|সেমি|ইঞ্চি|ইঞ্চ)?$/i)
      if (!match) break
      values.push(Number(match[1]))
    }
    const filtered = values.filter((value) => value >= 40 && value <= 70)
    if (filtered.length >= 3) return unique(filtered).map(String)
  }
  return []
}

/** Letter sizes from table rows: "| M | 24" |", "M\t40\t28", "M --- 27", "S    ০–১ বছর". */
const tableLetterSizes = (english) => {
  const rowRe = new RegExp(
    `^[ \\t]*(?:\\|[ \\t]*|[-*•][ \\t]*)?(${LETTER_ALT})(?![A-Za-z])[ \\t]*(?:\\||\\t|[:：]|[-–—]+|\\s{2,})(.+)$`,
    'gim'
  )
  // Scraped/collapsed copy turns table tabs into single spaces: "M 40 28 23".
  const spacedRowRe = new RegExp(
    `^[ \\t]*(?:\\|[ \\t]*|[-*•][ \\t]*)?(${LETTER_ALT})(?![A-Za-z])[ \\t]+(\\d.+)$`,
    'gim'
  )
  const letters = []
  for (const match of english.matchAll(rowRe)) {
    const rest = match[2] || ''
    // The rest of a real size row carries a measurement, an age or another size.
    if (!/\d|বছর|year|সাইজ/i.test(rest) && !LETTER_ANY_RE.test(rest)) continue
    letters.push(match[1])
  }
  for (const match of english.matchAll(spacedRowRe)) letters.push(match[1])
  return sortLetters(letters)
}

/** Explicit list: "Sizes Available: M, L, XL, 2XL" or "সাইজ: S, M, L, XL". */
const listLetterSizes = (english) => {
  const listRe = new RegExp(
    `(?:sizes?\\s*(?:available|options?)?|available\\s*sizes?|size\\s*(?:chart|guide)|সাইজ\\s*(?:চার্ট|গাইড|অপশন)?|উপলব্ধ\\s*সাইজ)\\s*[:：\\-–—]?\\s*((?:${LETTER_ALT})(?:\\s*(?:[,،/&+]|এবং|and|or|-|–)\\s*(?:${LETTER_ALT}))+)`,
    'gi'
  )
  const letters = []
  for (const match of english.matchAll(listRe)) {
    for (const token of match[1].match(LETTER_TOKEN_RE) || []) letters.push(token)
  }
  return sortLetters(letters)
}

/** Shoe sizes: only when the copy clearly says shoe/sandal and lists 36–46. */
const shoeSizes = (english) => {
  if (!/(?:\b(?:shoes?|sandal|sneaker|loafer|footwear)\b)|(?:জুতা|স্যান্ডেল|স্নিকার|লফার|পাদুকা)/i.test(english)) {
    return []
  }
  for (const line of english.split('\n')) {
    if (!/(?:size|সাইজ|মাপ)/i.test(line)) continue
    for (const run of numericRuns(line)) {
      const numbers = run.map((token) => token.value)
      if (numbers.length >= 3 && numbers.every((value) => value >= 36 && value <= 46)) {
        return numbers.map(String)
      }
    }
  }
  return []
}

/**
 * Reads the size list out of a product name/description. Suppliers write the
 * sizes as a table (`| M | 24" | …`), a length list (`লং সাইজ: ৫০, ৫২, ৫৪`),
 * a kids table (`S  ০–১ বছর`) or bangle sizes (`২.৪, ২.৬, ২.৮`). Returns an
 * empty array when the copy does not clearly describe sizes, so nothing is
 * guessed.
 */
export const deriveSizes = ({ name = '', description = '' } = {}) => {
  const text = `${name}\n${description}`
  if (!CLOTHING_RE.test(text)) return []
  // Supplier copy mixes CRLF/CR line endings; normalise so line parsers work.
  const english = toEnglishDigits(text).replace(/\r\n?/g, '\n')

  const bangles = bangleSizes(text, english)
  if (bangles.length >= 2) return bangles

  const lengths = lengthLineSizes(english)
  if (lengths.length >= 3) return lengths

  const columnLengths = lengthColumnSizes(english)
  if (columnLengths.length >= 3) return columnLengths

  const tableLetters = tableLetterSizes(english)
  if (tableLetters.length >= 2) return tableLetters

  const listLetters = listLetterSizes(english)
  if (listLetters.length >= 2) return listLetters

  const shoe = shoeSizes(english)
  if (shoe.length >= 3) return shoe

  // Kids sizes: "6 yrs … 8 yrs … 10 yrs". Needs at least two explicit ages.
  const years = []
  for (const match of english.matchAll(/(\d{1,2})\s*(?:yrs?|years?|y|বছর)\b/gi)) {
    const value = Number(match[1])
    if (value >= 1 && value <= 18) years.push(value)
  }
  if (unique(years).length >= 2) {
    return unique(years)
      .sort((a, b) => a - b)
      .map((value) => `${value} yrs`)
      .slice(0, 12)
  }

  // A single "Free Size" is still a real choice, but only for apparel.
  if (/(?:ফ্রি\s*সাইজ|free\s*size|\bone\s*size\b|ওয়ান\s*সাইজ)/i.test(text)) {
    return ['Free Size']
  }

  return []
}

/** Accepts supplier objects ({ name, hex }) and plain strings. */
export const normalizeColors = (colors) => {
  const list = Array.isArray(colors) ? colors : []
  const seen = new Set()
  const result = []
  for (const entry of list) {
    const name =
      typeof entry === 'string' ? entry : entry?.name || entry?.label || entry?.title || ''
    const hex = typeof entry === 'string' ? '' : entry?.hex || entry?.value || ''
    const trimmed = String(name || '').trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ name: trimmed, hex: String(hex || '').trim() })
  }
  return result
}
