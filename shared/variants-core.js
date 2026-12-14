// Size/variant helpers shared by the storefront, the admin panel and the
// ResellerHub merge. No browser or Node APIs, so the Vercel functions can use
// the same rules as the client.

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'

/** Bengali digits → English digits, so "৫০" and "50" match the same pattern. */
export const toEnglishDigits = (value) =>
  String(value ?? '').replace(/[০-৯]/g, (digit) => String(BN_DIGITS.indexOf(digit)))

// Only clothing-like products get an automatic size list. Parsing every product
// would turn things like "120 cm" or "50×75mm" into fake sizes.
const CLOTHING_RE =
  /\b(hoodie|jacket|abaya|borka|borqa|burqa|shirt|t-?shirt|tee|pant|trouser|dress|kimono|koti|sweatshirt|sweater|cardigan|saree|shari|kurti|kamiz|kameez|kamej|pajama|legging|blouse|skirt|frock|gown|coat|romper|jumpsuit|shoes?|sandal|sneaker|loafer|sleeve|socks?|inner|vest)\b/i

const LETTER_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL']
const LETTER_TOKEN = /XXS|XS|S|M|L|XL|XXL|2XL|3XL|4XL|5XL/gi

const unique = (items) => [...new Set(items)]

/**
 * Reads the size list out of a product name/description. Suppliers write the
 * sizes as a table (`| M | 24" | …`), a length list (`লং সাইজ: ৫০, ৫২, ৫৪`)
 * or a kids list (`6 yrs … 8 yrs`). Returns an empty array when the copy does
 * not clearly describe sizes, so nothing is guessed.
 */
export const deriveSizes = ({ name = '', description = '' } = {}) => {
  const text = `${name}\n${description}`
  if (!CLOTHING_RE.test(text)) return []
  const english = toEnglishDigits(text)

  // Abaya/borka length sizes: "লং সাইজ: ৫০, ৫২, ৫৪, ৫৬" or "Length: 50, 52, 54".
  const lengths = []
  const lengthRe =
    /(?:লং\s*সাইজ|লম্বা(?:\s*\([^)]*\))?|length(?:\s*(?:size|guide))?|long\s*size)[^0-9]{0,60}((?:\d{2}\s*(?:[,،/]|এবং|and|-)\s*){1,}\d{2})/gi
  for (const match of english.matchAll(lengthRe)) {
    const values = (match[1].match(/\d{2}/g) || [])
      .map(Number)
      .filter((value) => value >= 40 && value <= 70)
    if (values.length >= 2) lengths.push(...values)
  }
  if (lengths.length >= 2) return unique(lengths).map(String).slice(0, 12)

  // Kids sizes: "6 yrs … 8 yrs … 10 yrs".
  const years = []
  for (const match of english.matchAll(/(\d{1,2})\s*(?:yrs?|years?|বছর)\b/gi)) {
    const value = Number(match[1])
    if (value >= 1 && value <= 18) years.push(value)
  }
  if (unique(years).length >= 2) {
    return unique(years)
      .sort((a, b) => a - b)
      .map((value) => `${value} yrs`)
      .slice(0, 12)
  }

  // Letter sizes from a table row (`| M | 24" | 37" |`) or an explicit list
  // ("সাইজ: S, M, L, XL"). A single "M" in normal prose is ignored.
  const letters = []
  for (const match of english.matchAll(/\|\s*(XXS|XS|S|M|L|XL|XXL|2XL|3XL|4XL|5XL)\s*\|/gi)) {
    letters.push(match[1].toUpperCase())
  }
  const listRe =
    /(?:size|সাইজ)[^A-Za-z]{0,30}((?:XXS|XS|S|M|L|XL|XXL|2XL|3XL|4XL|5XL)(?:\s*(?:[,،/]|এবং|and|-)\s*(?:XXS|XS|S|M|L|XL|XXL|2XL|3XL|4XL|5XL))+)/gi
  for (const match of english.matchAll(listRe)) {
    for (const token of match[1].match(LETTER_TOKEN) || []) letters.push(token.toUpperCase())
  }
  const present = new Set(letters)
  return LETTER_ORDER.filter((size) => present.has(size)).slice(0, 12)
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
