// Generates the full Vision catalog used by the admin "import" button.
//
// Run:  node scripts/build-vision-catalog.cjs
// Output: public/data/vision-catalog.json + local WebP images under
//         public/images/products/vision-catalog/
//
// The catalog is intentionally stored as a static JSON file (not bundled)
// because it contains every Vision product and would otherwise bloat the app.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const sharp = require('sharp')

const ROOT = path.resolve(__dirname, '..')
const TMP = 'C:/Users/Lenovo/AppData/Local/Temp/opencode/vision/all'
const IMG_DIR = path.join(ROOT, 'public/images/products/vision-catalog')
const OUT_JSON = path.join(ROOT, 'public/data/vision-catalog.json')
const PLACEHOLDER = '/images/products/vision-catalog/placeholder.svg'

// Vision returns this URL with a 404; keep it out of the catalog.
const DEAD_IMAGES = new Set([
  'https://pub-e6994d488bb74ccc8927b25da20249fa.r2.dev/products/refrigerators/drive-1Qs2t_MSIPYr7iOpmTSO_5wvkWfBmSlDm-focused-2000-transparent.png',
  // Belongs to a different chest-freezer model, so do not attach it to the
  // ice-cream freezer that has no photo of its own.
  'https://pub-e6994d488bb74ccc8927b25da20249fa.r2.dev/products/excel/refrigerators/vsn-gd-chest-freezer-re-250l-white-multiwave-4a0dfccfa1d3519fddff.png',
])

const roots = [
  { slug: 'kitchen-appliances', name: 'Kitchen appliances', name_bn: 'কিচেন অ্যাপ্লায়েন্স' },
  { slug: 'home-appliances', name: 'Home Appliances', name_bn: 'হোম অ্যাপ্লায়েন্স' },
  { slug: 'tv-av', name: 'TV & AV', name_bn: 'টিভি ও এভি' },
  {
    slug: 'air-conditioning-refrigeration',
    name: 'AC & Refrigeration',
    name_bn: 'এসি ও রেফ্রিজারেশন',
  },
  { slug: 'cooling-solution', name: 'Cooling Solution', name_bn: 'কুলিং সলিউশন' },
  {
    slug: 'lifestyle-personal-care',
    name: 'Lifestyle & Personal Care',
    name_bn: 'লাইফস্টাইল ও পার্সোনাল কেয়ার',
  },
]

const leaves = {
  'air-conditioners': { slug: 'air-conditioner', name: 'Air Conditioner', name_bn: 'এয়ার কন্ডিশনার' },
  'air-coolers': { slug: 'air-cooler', name: 'Air Cooler', name_bn: 'এয়ার কুলার' },
  'air-fryers': { slug: 'air-fryer', name: 'Air Fryer', name_bn: 'এয়ার ফ্রায়ার' },
  blenders: { slug: 'blender-juicer', name: 'Blender & Juicer', name_bn: 'ব্লেন্ডার ও জুসার' },
  cctv: { slug: 'cctv', name: 'CCTV', name_bn: 'সিসিটিভি' },
  'electric-cookers': {
    slug: 'infrared-induction',
    name: 'Infrared/Induction',
    name_bn: 'ইনফ্রারেড/ইন্ডাকশন',
  },
  'electric-irons': { slug: 'electric-iron', name: 'Electric Iron', name_bn: 'ইলেকট্রিক আয়রন' },
  fans: { slug: 'fan', name: 'Fan', name_bn: 'ফ্যান' },
  'hair-dryers': { slug: 'hair-dryer', name: 'Hair Dryer', name_bn: 'হেয়ার ড্রায়ার' },
  'ice-cream-freezer': {
    slug: 'ice-cream-freezer',
    name: 'Ice Cream Freezer',
    name_bn: 'আইসক্রিম ফ্রিজার',
  },
  kettles: { slug: 'kettle', name: 'Kettle', name_bn: 'কেটলি' },
  mkb: { slug: 'mkb', name: 'MKB', name_bn: 'এমকেবি' },
  ovens: { slug: 'oven', name: 'Oven', name_bn: 'ওভেন' },
  refrigerators: { slug: 'refrigerator', name: 'Refrigerator', name_bn: 'রেফ্রিজারেটর' },
  'rice-cookers': { slug: 'rice-cooker', name: 'Rice Cooker', name_bn: 'রাইস কুকার' },
  'room-comforter': { slug: 'room-comforter', name: 'Room Comforter', name_bn: 'রুম কমফোর্টার' },
  'sound-system': { slug: 'sound-system', name: 'Sound System', name_bn: 'সাউন্ড সিস্টেম' },
  televisions: { slug: 'television', name: 'Television', name_bn: 'টেলিভিশন' },
  'washing-machines': {
    slug: 'washing-machine',
    name: 'Washing Machine',
    name_bn: 'ওয়াশিং মেশিন',
  },
  'water-purifiers': {
    slug: 'water-purifier',
    name: 'Water Purifier',
    name_bn: 'ওয়াটার পিউরিফায়ার',
  },
}

// Source slug -> already-imported product (slug, images and bilingual copy).
const riceSource = [
  'cookmate',
  'master-chef',
  'digital-multi-cooker-double-pot',
  'prime-pink-red',
  'cylinder-shaped-red-blue',
  'cylinder-shaped-special-coffee',
  'premium-pink-red',
]
const electricSource = [
  '40a4-eco',
  '40a3-hilife',
  'xi-30a3',
  'xi-26',
  'flaming',
  'furious',
  'glory',
  'magnetocook',
  '1204-eco',
  '2101-eco',
  'elitecook',
]

function loadExisting() {
  // Load each file separately so a missing export in one cannot break the other.
  let riceSrc = fs.readFileSync(path.join(ROOT, 'src/data/visionRiceCookers.js'), 'utf8')
  riceSrc = riceSrc.replace(/^export const /gm, 'const ') + '\nmodule.exports = { visionRiceCookers };'
  const riceTmp = path.join(TMP, 'existing-rice.cjs')
  fs.writeFileSync(riceTmp, riceSrc)
  const rice = require(riceTmp).visionRiceCookers

  let elecSrc = fs.readFileSync(path.join(ROOT, 'src/data/visionElectricCookers.js'), 'utf8')
  elecSrc =
    elecSrc.replace(/^export const /gm, 'const ') +
    '\nmodule.exports = { visionElectricCookers };'
  const elecTmp = path.join(TMP, 'existing-elec.cjs')
  fs.writeFileSync(elecTmp, elecSrc)
  const elec = require(elecTmp).visionElectricCookers

  const map = new Map()
  riceSource.forEach((slug, i) => map.set(slug, rice[i]))
  electricSource.forEach((slug, i) => map.set(slug, elec[i]))
  return map
}

function loadCardImages() {
  const read = (file) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(TMP, file), 'utf8'))
    } catch {
      return {}
    }
  }
  // cards-images.json maps slug -> array of image URLs collected from listing
  // pages. five-images.json holds the extra photos for the handful of products
  // whose detail payload has an empty gallery.
  const base = read('cards-images.json')
  const extra = read('five-images.json')
  const out = {}
  for (const [slug, list] of Object.entries(base)) {
    out[slug] = Array.isArray(list) ? [...list] : []
  }
  for (const [slug, list] of Object.entries(extra)) {
    out[slug] = [...new Set([...(out[slug] || []), ...(Array.isArray(list) ? list : [])])]
  }
  return out
}

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
}
function decodeEntities(text) {
  return String(text || '').replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? m)
}
function plain(html) {
  return decodeEntities(String(html || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

const NAME_WORDS = [
  ['Infrared/Induction Cooker', 'ইনফ্রারেড/ইন্ডাকশন কুকার'],
  ['Induction Cooker', 'ইন্ডাকশন কুকার'],
  ['Infrared Cooker', 'ইনফ্রারেড কুকার'],
  ['Rice Cooker', 'রাইস কুকার'],
  ['Pressure Cooker', 'প্রেসার কুকার'],
  ['Multi Cooker', 'মাল্টি কুকার'],
  ['Air Conditioner', 'এয়ার কন্ডিশনার'],
  ['Air Cooler', 'এয়ার কুলার'],
  ['Air Fryer', 'এয়ার ফ্রায়ার'],
  ['Washing Machine', 'ওয়াশিং মেশিন'],
  ['Water Purifier', 'ওয়াটার পিউরিফায়ার'],
  ['Room Comforter', 'রুম কমফোর্টার'],
  ['Chest Freezer', 'চেস্ট ফ্রিজার'],
  ['Ice Cream Freezer', 'আইসক্রিম ফ্রিজার'],
  ['Hair Dryer', 'হেয়ার ড্রায়ার'],
  ['Sound System', 'সাউন্ড সিস্টেম'],
  ['Google TV', 'গুগল টিভি'],
  ['Smart TV', 'স্মার্ট টিভি'],
  ['LED TV', 'এলইডি টিভি'],
  ['Television', 'টেলিভিশন'],
  ['Refrigerator', 'রেফ্রিজারেটর'],
  ['Microwave Oven', 'মাইক্রোওয়েভ ওভেন'],
  ['Hand Mixer', 'হ্যান্ড মিক্সার'],
  ['Hand Blender', 'হ্যান্ড ব্লেন্ডার'],
  ['Mixer Grinder', 'মিক্সার গ্রাইন্ডার'],
  ['Blender', 'ব্লেন্ডার'],
  ['Juicer', 'জুসার'],
  ['Kettle', 'কেটলি'],
  ['Oven', 'ওভেন'],
  ['Fan', 'ফ্যান'],
  ['Iron', 'আয়রন'],
  ['Camera', 'ক্যামেরা'],
  ['Clock', 'ঘড়ি'],
]
function translateName(name) {
  let out = String(name || '').replace(/^vision\s+/i, '')
  for (const [en, bn] of NAME_WORDS) {
    out = out.replace(new RegExp(en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), bn)
  }
  return out
}

const LABELS = {
  Brand: 'ব্র্যান্ড',
  Model: 'মডেল',
  Category: 'ক্যাটাগরি',
  Type: 'ধরন',
  Capacity: 'ক্যাপাসিটি',
  Power: 'পাওয়ার',
  Voltage: 'ভোল্টেজ',
  Frequency: 'ফ্রিকোয়েন্সি',
  Color: 'রঙ',
  Colour: 'রঙ',
  Material: 'ম্যাটেরিয়াল',
  Weight: 'ওজন',
  Warranty: 'ওয়ারেন্টি',
  'Product code': 'প্রোডাক্ট কোড',
  'Special feature': 'বিশেষ ফিচার',
  'Safety feature': 'নিরাপত্তা ফিচার',
  Control: 'কন্ট্রোল',
  Build: 'বডি',
  Display: 'ডিসপ্লে',
  'Power consumption': 'বিদ্যুৎ খরচ',
  'Energy saving': 'বিদ্যুৎ সাশ্রয়',
  'Operating temperature': 'অপারেটিং তাপমাত্রা',
  'Water tank': 'পানির ট্যাংক',
  'Air flow': 'এয়ার ফ্লো',
  'Coverage area': 'কাভারেজ এরিয়া',
  'Noise level': 'শব্দের মাত্রা',
  'Net capacity': 'নেট ক্যাপাসিটি',
  'Gross volume': 'গ্রস ভলিউম',
  Dimensions: 'মাত্রা',
}
const TITLES = {
  'Product information': 'পণ্যের তথ্য',
  'Features and safety': 'ফিচার ও নিরাপত্তা',
  'Technical specifications': 'টেকনিক্যাল স্পেসিফিকেশন',
  'Physical specifications': 'ফিজিক্যাল স্পেসিফিকেশন',
  'Additional specifications': 'অতিরিক্ত স্পেসিফিকেশন',
  'Available variants': 'যেসব ভ্যারিয়েন্ট পাওয়া যায়',
}

function specLines(specs, translate) {
  const lines = []
  const seen = new Set()
  for (const spec of specs || []) {
    const title = String(spec.title || '').trim()
    if (!title || seen.has(title)) continue
    seen.add(title)
    lines.push('', '## ' + (translate ? TITLES[title] || title : title))
    for (const row of spec.rows || []) {
      const label = String(row.label || '').trim()
      const value = plain(row.value)
      if (!label && !value) continue
      const shown = translate ? LABELS[label] || label : label
      lines.push(`- ${shown}: ${value}`)
    }
  }
  return lines
}

function buildDescriptions(detail, translate) {
  const info = translate
    ? [
        '## পণ্যের তথ্য',
        `- ব্র্যান্ড: ${detail.brand || 'Vision'}`,
        `- মডেল: ${plain(detail.title)}`,
        `- ধরন: ${translateName(detail.category)}`,
      ]
    : [
        '## Product information',
        `- Brand: ${detail.brand || 'Vision'}`,
        `- Model: ${plain(detail.title)}`,
        `- Type: ${detail.category || ''}`,
      ]

  const defaultVariant = (detail.variants || []).find((v) => v.isDefault) || (detail.variants || [])[0]
  const sku = defaultVariant?.sku || detail.sku
  const code = defaultVariant?.productCode || detail.productCode
  if (sku) info.push(`- SKU: ${sku}`)
  if (code) info.push(`${translate ? '- প্রোডাক্ট কোড' : '- Product code'}: ${code}`)

  const summary = plain(detail.shortDescription) || plain(detail.description)
  const lines = [...info]
  if (summary) lines.push('', summary)

  lines.push(...specLines(detail.specifications, translate))

  const variants = detail.variants || []
  if (variants.length > 1) {
    lines.push('', `## ${translate ? TITLES['Available variants'] : 'Available variants'}`)
    for (const v of variants) {
      const label = plain(v.title) || v.sku || 'Variant'
      lines.push(`- ${label}: ৳${Number(v.price || detail.price || 0).toLocaleString('en-US')}`)
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function pickUnit(detail) {
  const variant = (detail.variants || []).find((v) => v.isDefault) || (detail.variants || [])[0]
  const values = Object.values(variant?.selectedOptions || {})
  const match = values.find((v) => /\d/.test(v) && /(l|ml|kg|g|inch|w|ton|tr|v|liter|litre)/i.test(v))
  return match ? String(match) : '1 pc'
}

function mediaUrl(entry) {
  if (!entry) return ''
  if (typeof entry === 'string') return entry
  if (typeof entry === 'object' && entry.url && (!entry.type || entry.type === 'IMAGE')) {
    return entry.url
  }
  return ''
}

function productUrls(detail, cardImages) {
  const urls = []
  const push = (u) => {
    const url = mediaUrl(u)
    if (url && /^https?:\/\//.test(url) && !DEAD_IMAGES.has(url) && !urls.includes(url)) {
      urls.push(url)
    }
  }
  for (const u of detail.gallery || []) push(u)
  for (const u of detail.media || []) push(u)
  for (const v of detail.variants || []) {
    push(v.image)
    for (const u of v.gallery || []) push(u)
  }
  // A few Vision products have an empty detail gallery. Their listing cards
  // still carry photos, so use those as a fallback before giving up.
  for (const u of cardImages[detail.slug] || []) push(u)
  return urls.slice(0, 8)
}

async function downloadImage(url, dest) {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
    },
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const buffer = Buffer.from(await res.arrayBuffer())
  const tmp = dest + '.tmp'
  await sharp(buffer)
    .rotate()
    .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 76 })
    .toFile(tmp)
  fs.copyFileSync(tmp, dest)
  fs.unlinkSync(tmp)
}

async function main() {
  const details = JSON.parse(fs.readFileSync(path.join(TMP, 'detail-products.json'), 'utf8'))
  const existing = loadExisting()
  const cardImages = loadCardImages()

  // Start clean: previous runs may have left half-downloaded files whose names
  // no longer line up with the (now fixed) image ordering.
  fs.rmSync(IMG_DIR, { recursive: true, force: true })
  fs.mkdirSync(IMG_DIR, { recursive: true })
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true })

  const placeholderSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#f3f4f6"/>
  <rect x="250" y="190" width="300" height="420" rx="28" fill="#e5e7eb" stroke="#9ca3af" stroke-width="10"/>
  <line x1="250" y1="330" x2="550" y2="330" stroke="#9ca3af" stroke-width="8"/>
  <rect x="500" y="230" width="16" height="70" rx="8" fill="#9ca3af"/>
  <rect x="500" y="360" width="16" height="50" rx="8" fill="#9ca3af"/>
  <text x="400" y="700" font-family="Arial, sans-serif" font-size="34" fill="#6b7280" text-anchor="middle">ছবি শীঘ্রই আসছে</text>
</svg>`
  fs.writeFileSync(path.join(IMG_DIR, 'placeholder.svg'), placeholderSvg)

  // Pass 1: work out which remote images each product needs.
  const entries = details.map((item, index) => {
    const detail = item.detail
    const prev = existing.get(detail.slug)
    return {
      index,
      root: item.root,
      detail,
      prev,
      urls: prev ? [] : productUrls(detail, cardImages),
    }
  })

  const usedPaths = new Map() // remote url -> local path
  const tasks = []
  for (const entry of entries) {
    entry.local = []
    for (let i = 0; i < entry.urls.length; i++) {
      const url = entry.urls[i]
      let rel = usedPaths.get(url)
      if (!rel) {
        const slug = entry.detail.slug.replace(/[^a-z0-9-]/gi, '-').slice(0, 90)
        const file = `${slug}-${i + 1}.webp`
        rel = `/images/products/vision-catalog/${file}`
        usedPaths.set(url, rel)
        tasks.push({ url, dest: path.join(IMG_DIR, file) })
      }
      entry.local.push({ url, rel })
    }
  }

  // Pass 2: download + convert. Track which remote URLs really produced a file.
  let done = 0
  let failed = 0
  let next = 0
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (true) {
        const i = next++
        if (i >= tasks.length) return
        const task = tasks[i]
        try {
          await downloadImage(task.url, task.dest)
        } catch (e) {
          failed++
          console.log('image failed:', task.url.slice(-70), e.message)
        }
        done++
        if (done % 25 === 0) console.log(`images ${done}/${tasks.length}`)
      }
    })
  )

  const okRel = new Set()
  for (const task of tasks) {
    if (fs.existsSync(task.dest) && fs.statSync(task.dest).size > 0) okRel.add(task.dest)
  }

  // Pass 3: build the product objects.
  const products = entries.map(({ index, root, detail, prev, local }) => {
    let images
    if (prev) {
      images = [...(prev.images || [prev.image]).filter(Boolean)]
    } else {
      images = local
        .filter(({ rel }) => okRel.has(path.join(IMG_DIR, path.basename(rel))))
        .map(({ rel }) => rel)
    }
    if (!images.length) images = [PLACEHOLDER]

    const defaultVariant =
      (detail.variants || []).find((v) => v.isDefault) || (detail.variants || [])[0]
    const price = Number(detail.price || defaultVariant?.price || 0)
    const oldPrice = Number(detail.compareAtPrice || defaultVariant?.compareAtPrice || 0)

    if (prev) {
      return {
        ...prev,
        id: prev.id || 700000 + index,
        createdAt: prev.createdAt || new Date().toISOString(),
        category: prev.category || 'kitchen-appliances',
        price,
        oldPrice: oldPrice > price ? oldPrice : 0,
        stock: prev.stock || 10,
        images,
        image: images[0],
        gallery: [...images],
      }
    }

    return {
      id: 700000 + index,
      createdAt: new Date().toISOString(),
      name: plain(detail.title),
      name_bn: translateName(plain(detail.title)),
      slug: 'vision-' + detail.slug,
      category: root,
      subcategory: leaves[detail.categorySlug]?.slug || detail.categorySlug,
      brand: detail.brand || 'Vision',
      unit: pickUnit(detail),
      price,
      oldPrice: oldPrice > price ? oldPrice : 0,
      stock: 10,
      badges: [],
      featured: false,
      top: false,
      rating: 0,
      reviewCount: 0,
      sold: 0,
      images,
      image: images[0],
      gallery: [...images],
      description: buildDescriptions(detail, false),
      description_bn: buildDescriptions(detail, true),
    }
  })

  const categoryTree = roots.map((root) => {
    const children = Object.entries(leaves)
      .filter(([leaf]) =>
        products.some((p) => p.subcategory === leaves[leaf].slug && p.category === root.slug)
      )
      .map(([, leaf]) => leaf)
    return { ...root, image: '', children }
  })

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'https://vision.com.bd/',
    categories: categoryTree,
    products,
  }
  fs.writeFileSync(OUT_JSON, JSON.stringify(payload, null, 2))

  console.log('products:', products.length)
  console.log('images downloaded:', tasks.length, '| failed:', failed)
  console.log('placeholder products:', products.filter((p) => p.image === PLACEHOLDER).length)
  console.log('json size:', (fs.statSync(OUT_JSON).size / 1024).toFixed(0) + ' KB')
  console.log(
    'image size:',
    (
      fs
        .readdirSync(IMG_DIR)
        .reduce((sum, f) => sum + fs.statSync(path.join(IMG_DIR, f)).size, 0) /
      1024 /
      1024
    ).toFixed(2) + ' MB'
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
