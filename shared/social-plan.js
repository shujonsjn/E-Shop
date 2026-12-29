// Builds a scheduled queue of Facebook Page posts from the store catalogue.
//
// The plan only fills empty time slots (default: 2 posts/day for the next 7
// days, Dhaka time) and avoids repeating the same product or category that is
// already queued or was posted recently. Content is mixed across several
// formats — product spotlights, discounts, category showcases, new arrivals,
// gift ideas, ordering guides, tips and engagement questions — and each caption
// rotates through different layouts, CTAs and hashtag sets so consecutive posts
// do not look identical. Every post is saved in the queue so the admin can
// review/edit it before it goes out.

import { absoluteUrl, productPath, titleFromSlug, truncateText } from './seo-core.js'

const ORIGIN = 'https://kinile.com'
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000
const NEW_ARRIVAL_WINDOW_MS = 21 * 24 * 60 * 60 * 1000
const MAX_POST_IMAGES = 10

export const DEFAULT_SOCIAL_SETTINGS = Object.freeze({
  autoFill: true,
  days: 7,
  postsPerDay: 2,
})

export const normalizeSocialSettings = (value) => {
  const raw = value && typeof value === 'object' ? value : {}
  const days = Math.min(14, Math.max(1, Math.floor(Number(raw.days) || DEFAULT_SOCIAL_SETTINGS.days)))
  const postsPerDay = Math.min(
    4,
    Math.max(1, Math.floor(Number(raw.postsPerDay) || DEFAULT_SOCIAL_SETTINGS.postsPerDay))
  )
  return {
    autoFill:
      raw.autoFill === undefined
        ? DEFAULT_SOCIAL_SETTINGS.autoFill
        : Boolean(raw.autoFill),
    days,
    postsPerDay,
  }
}

const SLOT_TIMES = {
  1: ['11:00'],
  2: ['11:00', '19:30'],
  3: ['10:00', '15:00', '20:00'],
  4: ['09:30', '13:00', '16:30', '20:30'],
}

export const slotTimesFor = (postsPerDay) => {
  const count = Math.min(4, Math.max(1, Math.floor(Number(postsPerDay) || 2)))
  return SLOT_TIMES[count]
}

const dhakaDateParts = (date) => {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS)
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
  }
}

const slotIso = (baseDate, dayOffset, hhmm) => {
  const { y, m, d } = dhakaDateParts(baseDate)
  const [hh, mm] = String(hhmm).split(':').map(Number)
  const wallUtc = Date.UTC(y, m, d + dayOffset, hh || 0, mm || 0)
  return new Date(wallUtc - DHAKA_OFFSET_MS).toISOString()
}

const hashSeed = (value) => {
  const text = String(value ?? '')
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const pickArray = (list, seed = 0) => {
  if (!Array.isArray(list) || list.length === 0) return null
  const index = Math.abs(Math.trunc(Number(seed) || 0)) % list.length
  return list[index]
}

const formatTaka = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return ''
  return `৳${Math.round(number).toLocaleString('en-US')}`
}

const productName = (product) =>
  String(product?.name || product?.name_bn || '').trim() || 'Product'

const productImages = (product, seed = 0, max = MAX_POST_IMAGES) => {
  const source = []
  if (Array.isArray(product?.images)) source.push(...product.images)
  if (product?.image) source.push(product.image)
  if (Array.isArray(product?.gallery)) source.push(...product.gallery)
  const seen = new Set()
  const images = []
  source.forEach((candidate) => {
    const value = absoluteUrl(candidate, ORIGIN)
    if (!/^https?:\/\//i.test(value) || seen.has(value)) return
    seen.add(value)
    images.push(value)
  })
  if (images.length === 0) return []
  const offset = Math.abs(Math.trunc(Number(seed) || 0)) % images.length
  const rotated = [...images.slice(offset), ...images.slice(0, offset)]
  const limit = Math.max(1, Math.trunc(Number(max) || MAX_POST_IMAGES))
  return rotated.slice(0, limit)
}

const productImage = (product, seed = 0) => productImages(product, seed, 1)[0] || ''

const combineImages = (groups, seed = 0, max = MAX_POST_IMAGES) => {
  const seen = new Set()
  const images = []
  groups.flat().forEach((candidate) => {
    const value = absoluteUrl(candidate, ORIGIN)
    if (!/^https?:\/\//i.test(value) || seen.has(value)) return
    seen.add(value)
    images.push(value)
  })
  if (!images.length) return []
  const offset = Math.abs(Math.trunc(Number(seed) || 0)) % images.length
  const rotated = [...images.slice(offset), ...images.slice(0, offset)]
  return rotated.slice(0, Math.max(1, Math.trunc(Number(max) || MAX_POST_IMAGES)))
}

const categoryPostImages = (category, items, seed = 0) => {
  const images = []
  const cover = absoluteUrl(category?.image, ORIGIN)
  if (/^https?:\/\//i.test(cover)) images.push(cover)
  const itemImages = combineImages(
    items.map((item) => productImages(item, 0)),
    seed,
    MAX_POST_IMAGES
  )
  itemImages.forEach((url) => {
    if (!images.includes(url)) images.push(url)
  })
  return images.slice(0, MAX_POST_IMAGES)
}

// Catalogue descriptions come from different suppliers: some are HTML, some
// are markdown with headings and spec bullets. Turn them into clean prose for
// the caption body while keeping labelled feature/spec lines available for a
// separate bullet list.
const stripHtmlToLines = (raw) => {
  let text = String(raw ?? '').trim()
  if (!text) return []
  if (/<[a-z][\s\S]*>/i.test(text)) {
    text = text
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
  }
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
  return text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
}

const stripMarkdown = (line) =>
  String(line || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\*([^*\n]+)\*$/, '$1')
    .replace(/\s+/g, ' ')
    .trim()

const EMOJI_PREFIX_RE = /^[^A-Za-z0-9\u0980-\u09FF]+/
const FEATURE_HEADING_RE =
  /^(product details?|product information|পণ্যের তথ্য|description|বিবরণ|বর্ণনা|key features?|features?|বৈশিষ্ট্যসমূহ|মূল বৈশিষ্ট্যসমূহ|বৈশিষ্ট্য|specifications?|স্পেসিফিকেশন|why choose|কেন কিনবেন|কেন এটি|কেন এই|benefits?|সুবিধা(সমূহ)?|ordering|অর্ডার প্রক্রিয়া|package includes?|প্যাকেজে কি)/i

const isHeadingLine = (line) => {
  const raw = String(line || '').trim()
  if (!raw) return true
  if (/^#{1,6}\s/.test(raw)) return true
  const clean = stripMarkdown(raw).replace(EMOJI_PREFIX_RE, '').trim()
  if (!clean) return true
  if (FEATURE_HEADING_RE.test(clean) && clean.length <= 110) return true
  if (/[:：]\s*$/.test(clean) && clean.length <= 80) return true
  return false
}

const cleanDescription = (raw) => {
  const lines = stripHtmlToLines(raw)
  const prose = []
  lines.forEach((line) => {
    if (isHeadingLine(line)) return
    const trimmed = line.trim()
    if (/^[-*•–—]\s+/.test(trimmed)) return
    const clean = stripMarkdown(trimmed)
      .replace(/^[-–—•*]\s*/, '')
      .replace(/^(description|বিবরণ|বর্ণনা)\s*[:：-]\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!clean || clean.length < 18) return
    if (/#[\w\u0980-\u09FF]+/.test(clean) && clean.length < 160) return
    // Labelled feature/spec lines are shown as bullets, not inline prose.
    if (/^[^:：]{1,42}[:：]\s*\S/.test(clean) && clean.length < 230) return
    prose.push(clean)
  })
  if (prose.length > 0) return prose.join(' ')
  return lines
    .map(stripMarkdown)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const featureCandidates = (product) => {
  const sources = [
    product?.description_bn,
    product?.description,
    product?.short_bn,
    product?.short,
  ]
  const lines = []
  sources.forEach((value) => {
    if (value) lines.push(...stripHtmlToLines(value))
  })
  const name = productName(product).toLowerCase()
  const seen = new Set()
  const out = []
  const push = (text) => {
    const value = truncateText(String(text || '').replace(/\s+/g, ' ').trim(), 130)
    if (!value || value.length < 8) return
    const key = value.toLowerCase().replace(/[^a-z0-9\u0980-\u09FF]+/g, '')
    if (!key || seen.has(key)) return
    seen.add(key)
    out.push(value)
  }
  lines.forEach((line) => {
    if (isHeadingLine(line)) return
    const trimmed = line.trim()
    if (/^https?:\/\//i.test(trimmed)) return
    if (/#[\w\u0980-\u09FF]+/.test(trimmed) && trimmed.length < 160) return
    const bullet = /^[-*•–—]\s+/.test(trimmed)
    const clean = stripMarkdown(trimmed)
      .replace(/^[-–—•*]\s*/, '')
      .replace(EMOJI_PREFIX_RE, '')
      .trim()
    if (!clean || clean.length < 8) return
    if (clean.toLowerCase().startsWith(name) && clean.length < name.length + 35) return
    const colonMatch = clean.match(/^([^:：]{2,48})[:：]\s*(.+)$/)
    if (colonMatch) {
      const label = colonMatch[1].trim()
      const value = colonMatch[2].trim()
      if (!/[।?]/.test(label) && value.length >= 3 && clean.length <= 190) {
        push(`${label}: ${value}`)
        return
      }
    }
    if (bullet) {
      push(clean)
      return
    }
    // Short plain spec lines (e.g. "Bluetooth 5.3", "Battery: 800mAh").
    if (clean.length <= 72 && /\d/.test(clean) && !/[।]/.test(clean)) {
      push(clean)
    }
  })
  return out
}

const productFeatures = (product, seed = 0, max = 4) => {
  const list = featureCandidates(product)
  if (list.length === 0) return []
  const offset = Math.abs(Math.trunc(Number(seed) || 0)) % list.length
  const picked = []
  for (let i = 0; i < list.length && picked.length < max; i += 1) {
    picked.push(list[(offset + i) % list.length])
  }
  return picked
}

const blurbKey = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '')
    .slice(0, 60)

// Supplier catalogues often repeat the same boilerplate description across
// products. Skip a blurb that was already used earlier in the same batch and
// fall back to another copy field instead.
const productBlurb = (product, usedBlurbs, maxLen = 420) => {
  const candidates = [
    product?.description_bn,
    product?.short_bn,
    product?.description,
    product?.short,
  ]
  for (const candidate of candidates) {
    const text = truncateText(cleanDescription(candidate), maxLen)
    if (!text) continue
    const key = blurbKey(text)
    if (key && usedBlurbs?.has(key)) continue
    if (key && usedBlurbs) usedBlurbs.add(key)
    return text
  }
  return ''
}

const cleanPhone = (settings) =>
  String(
    settings?.callOrderNumber || settings?.sitePhone || settings?.whatsappNumber || ''
  ).trim()

const freeDeliveryLine = (settings) => {
  const threshold = Number(settings?.freeDeliveryThreshold || 0)
  if (Number.isFinite(threshold) && threshold > 0) {
    return `${formatTaka(threshold)}+ অর্ডারে ফ্রি ডেলিভারি`
  }
  return ''
}

const deliveryLine = (settings) => {
  const free = freeDeliveryLine(settings)
  if (free) return `${free} | ক্যাশ অন ডেলিভারি`
  return 'সারা বাংলাদেশে হোম ডেলিভারি | ক্যাশ অন ডেলিভারি'
}

const GENERIC_TAGS = [
  '#OnlineShoppingBangladesh',
  '#OnlineShoppingBD',
  '#CashOnDelivery',
  '#HomeDelivery',
  '#ShoppingBangladesh',
  '#Bangladesh',
]

const toHashtag = (value) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/[\u0980-\u09FF]/.test(raw)) {
    const words = raw.split(/[^A-Za-z0-9\u0980-\u09FF]+/).filter(Boolean)
    if (!words.length) return ''
    return `#${words.join('').slice(0, 30)}`
  }
  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  if (!words.length) return ''
  return `#${words
    .slice(0, 4)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')}`.slice(0, 31)
}

const hashtagsFor = ({ seed = 0, tags = [], limit = 9 } = {}) => {
  const offset = Math.abs(Math.trunc(Number(seed) || 0))
  const list = ['#Kinile', '#KinileBD']
  const genericStart = offset % GENERIC_TAGS.length
  const genericCount = 3 + (offset % 2)
  for (let i = 0; i < genericCount; i += 1) {
    list.push(GENERIC_TAGS[(genericStart + i) % GENERIC_TAGS.length])
  }
  tags.forEach((tag) => {
    const clean = toHashtag(tag)
    if (!clean) return
    if (list.some((item) => item.toLowerCase() === clean.toLowerCase())) return
    list.push(clean)
  })
  return list.slice(0, Math.max(4, Math.min(12, limit))).join(' ')
}

const discountPercent = (product) => {
  const price = Number(product?.price)
  const oldPrice = Number(product?.oldPrice)
  if (!(price > 0) || !(oldPrice > price)) return 0
  return Math.round(((oldPrice - price) / oldPrice) * 100)
}

const joinLines = (lines) => {
  const out = []
  lines.forEach((line) => {
    const text = String(line ?? '').replace(/\s+$/g, '')
    if (!text) {
      if (out.length && out[out.length - 1] !== '') out.push('')
      return
    }
    out.push(text)
  })
  while (out.length && out[out.length - 1] === '') out.pop()
  return out.join('\n')
}

const orderLines = ({ link, phone, seed = 0 }) => {
  const style = Math.abs(Math.trunc(Number(seed) || 0)) % 4
  const lines = []
  if (style === 0) lines.push(`🛒 অর্ডার করুন: ${link}`)
  else if (style === 1) lines.push(`🛒 এখনই অর্ডার করুন: ${link}`)
  else if (style === 2) lines.push(`🔗 বিস্তারিত ও অর্ডার: ${link}`)
  else lines.push(`🛍️ ভিজিট করুন: ${link}`)
  if (phone) {
    lines.push(style === 1 ? `📞 কল করুন: ${phone}` : `📞 ${phone}`)
  }
  return lines
}

const categoryName = (category) =>
  String(category?.name || category?.name_bn || '').trim() ||
  titleFromSlug(String(category?.slug || ''))

const productDetailLines = ({ product, categoryLabel = '' }) => {
  const lines = []
  const name = productName(product)
  const nameBn = String(product?.name_bn || '').trim()
  if (nameBn && nameBn !== name) lines.push(`📝 ${nameBn}`)
  const meta = []
  if (categoryLabel) meta.push(`ক্যাটাগরি: ${categoryLabel}`)
  const brand = String(product?.brand || '').trim()
  if (brand) meta.push(`ব্র্যান্ড: ${brand}`)
  const rating = Number(product?.rating)
  const reviews = Number(product?.reviewCount)
  if (rating > 0) {
    meta.push(`রেটিং: ${rating} ⭐${reviews > 0 ? ` (${reviews} রিভিউ)` : ''}`)
  }
  const sold = Number(product?.sold)
  if (sold > 0) meta.push(`${sold}+ বিক্রি`)
  if (meta.length) lines.push(meta.join(' | '))
  const stock = Number(product?.stock)
  if (Number.isFinite(stock) && stock > 0) {
    lines.push('✅ স্টকে আছে — আজই অর্ডার করুন')
  }
  return lines
}

const productCaption = ({
  product,
  settings,
  kind,
  variant = 0,
  seed = 0,
  categoryLabel = '',
  blurb = '',
  features = [],
}) => {
  const name = productName(product)
  const price = formatTaka(product?.price)
  const oldPrice = formatTaka(product?.oldPrice)
  const off = discountPercent(product)
  const discounted = Boolean(price && oldPrice && off > 0)
  const link = `${ORIGIN}${productPath(product)}`
  const phone = cleanPhone(settings)
  const delivery = deliveryLine(settings)
  const offset = Math.abs(Math.trunc(Number(variant) || 0))
  const tags = hashtagsFor({
    seed: seed + offset * 7,
    tags: [categoryLabel || product?.category, product?.brand, name],
    limit: 10,
  })
  const cta = orderLines({ link, phone, seed: offset })
  const detailLines = productDetailLines({ product, categoryLabel })
  const featureLines = features.length
    ? ['', '✨ পণ্যের বৈশিষ্ট্য:', ...features.map((item) => `• ${item}`)]
    : []
  const priceLine = price
    ? discounted
      ? `💰 দাম: ${price} (আগে ${oldPrice} — ${off}% ছাড়)`
      : `💰 দাম: ${price}`
    : ''
  const discountLine = discounted
    ? `💸 ছাড়: আগে ${oldPrice} — এখন ${price} (${off}% ছাড়)`
    : ''
  const lines = []

  if (kind === 'offer' && discounted) {
    switch (offset % 4) {
      case 0:
        lines.push(`🔥 বিশেষ অফার! ${name}`, '')
        lines.push(`আগে ${oldPrice} — এখন মাত্র ${price} (${off}% ছাড়!)`)
        if (blurb) lines.push('', blurb)
        lines.push(...featureLines)
        if (detailLines.length) lines.push('', ...detailLines)
        lines.push('', `🚚 ${delivery}`, ...cta)
        lines.push('⏳ সীমিত সময়ের অফার — স্টক থাকতেই নিন!')
        break
      case 1:
        lines.push(`দাম কমেছে! 📉 ${name}`, '')
        lines.push(`আগে ${oldPrice} → এখন ${price} (${off}% ছাড়)`)
        if (blurb) lines.push('', blurb)
        lines.push(...featureLines)
        if (detailLines.length) lines.push('', ...detailLines)
        lines.push('', `🚚 ${delivery}`, ...cta)
        lines.push('⏳ অফারটি সীমিত সময়ের জন্য')
        break
      case 2:
        lines.push(`${off}% ছাড় — মিস করবেন না! 🔥`, '', name)
        lines.push(`আগে ${oldPrice} — এখন ${price}`)
        if (blurb) lines.push('', blurb)
        lines.push(...featureLines)
        if (detailLines.length) lines.push('', ...detailLines)
        lines.push('', `🚚 ${delivery}`, ...cta)
        break
      default:
        lines.push(`🔥 ${name} — ${price}`, '')
        if (blurb) lines.push(blurb, '')
        lines.push(`আগে ${oldPrice} | ${off}% ছাড়`)
        lines.push(...featureLines)
        if (detailLines.length) lines.push('', ...detailLines)
        lines.push('', `🚚 ${delivery}`, ...cta)
        break
    }
    lines.push('', tags)
    return joinLines(lines)
  }

  if (kind === 'new') {
    if (offset % 2 === 0) {
      lines.push(`🆕 নতুন এসেছে! ${name}`, '')
      if (blurb) lines.push(blurb, '')
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      if (priceLine) lines.push('', priceLine)
      lines.push(`🚚 ${delivery}`, ...cta)
    } else {
      lines.push(`${name} — নতুন অ্যারাইভাল 🆕`, '')
      if (blurb) lines.push(blurb, '')
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      if (priceLine) lines.push('', priceLine)
      lines.push(`🚚 ${delivery}`, ...cta)
    }
    lines.push('', tags)
    return joinLines(lines)
  }

  if (kind === 'gift') {
    if (offset % 2 === 0) {
      lines.push(
        '🎁 প্রিয়জনকে কী দেবেন ভেবে পাচ্ছেন না?',
        '',
        `${name} হতে পারে দারুণ একটি উপহার!`
      )
      if (blurb) lines.push('', blurb)
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      if (priceLine) lines.push('', priceLine)
      lines.push(`🚚 ${delivery}`, ...cta)
    } else {
      lines.push(`উপহারের আইডিয়া 🎁 ${name}`, '')
      if (blurb) lines.push(blurb, '')
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      if (priceLine) lines.push('', priceLine)
      lines.push(`🚚 ${delivery}`, ...cta)
    }
    lines.push('', tags)
    return joinLines(lines)
  }

  // Regular product post — rotate between five layouts.
  switch (offset % 5) {
    case 0:
      lines.push(`✨ ${name}`)
      if (blurb) lines.push('', blurb)
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      if (priceLine) lines.push('', priceLine)
      lines.push(`🚚 ${delivery}`, ...cta)
      break
    case 1:
      lines.push(
        categoryLabel
          ? `${categoryLabel} থেকে কিছু খুঁজছেন? 🤔`
          : 'নতুন কিছু খুঁজছেন? 🤔',
        ''
      )
      lines.push(price ? `${name} — ${price}` : name)
      if (blurb) lines.push('', blurb)
      if (discountLine) lines.push('', discountLine)
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      lines.push('', `🚚 ${delivery}`, ...cta)
      break
    case 2:
      lines.push(price ? `${name} — ${price} 🛍️` : `${name} 🛍️`)
      if (blurb) lines.push('', blurb)
      if (discountLine) lines.push('', discountLine)
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      lines.push('', `✅ ${delivery}`, ...cta)
      break
    case 3:
      lines.push(price ? `মাত্র ${price}-এ ${name} 💥` : `${name} 💥`)
      if (blurb) lines.push('', blurb)
      if (discountLine) lines.push('', discountLine)
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      lines.push('', `🚚 ${delivery}`, ...cta)
      break
    default:
      lines.push(`${name} — ঘরে পেতে অর্ডার করুন 🚚`, '')
      if (blurb) lines.push(blurb, '')
      lines.push(...featureLines)
      if (detailLines.length) lines.push('', ...detailLines)
      if (priceLine) lines.push('', priceLine)
      lines.push(`✅ ${delivery}`, ...cta)
      break
  }
  lines.push('', tags)
  return joinLines(lines)
}

const categoryCaption = ({ category, items, settings, variant = 0, seed = 0 }) => {
  const slug = String(category.slug || '')
  const name = categoryName(category)
  const phone = cleanPhone(settings)
  const link = `${ORIGIN}/collections/${encodeURIComponent(slug)}`
  const blurb = truncateText(
    cleanDescription(category.description || category.description_bn || ''),
    300
  )
  const offset = Math.abs(Math.trunc(Number(variant) || 0))
  const tags = hashtagsFor({
    seed: seed + offset * 7,
    tags: [slug, category.name_bn, category.name],
    limit: 9,
  })
  const delivery = deliveryLine(settings)
  const style = offset % 3
  const lines = []

  if (style === 0) {
    lines.push(`🛍️ ${name} — বেছে নিন আপনার পছন্দের পণ্য`, '')
    lines.push(
      blurb ||
        `Kinile.com-এ ${name} ক্যাটাগরিতে পাচ্ছেন মানসম্মত পণ্য, দ্রুত হোম ডেলিভারিসহ।`
    )
    lines.push('')
    lines.push(`নিচে ${name} ক্যাটাগরির কিছু পছন্দের পণ্য দেখে নিন:`)
  } else if (style === 1) {
    lines.push(`🛍️ ${name} — এক নজরে কয়েকটি পছন্দের পণ্য`, '')
    lines.push(
      blurb ||
        `আপনার পছন্দের তালিকায় যোগ করতে দেখে নিন ${name} ক্যাটাগরির কিছু পণ্য।`
    )
    lines.push('')
    lines.push('✨ এই ক্যাটাগরির নির্বাচিত পণ্য:')
  } else {
    lines.push(`কোনটি নেবেন? 🤔 ${name} ক্যাটাগরি থেকে কয়েকটি অপশন`, '')
    lines.push(
      blurb ||
        'পছন্দের পণ্যটি বেছে নিয়ে অর্ডার করে ফেলুন — ক্যাশ অন ডেলিভারি সুবিধাসহ।'
    )
    lines.push('')
    lines.push('👉 পছন্দের তালিকায় রাখতে দেখে নিন:')
  }

  if (items.length) {
    lines.push('')
    items.forEach((item) => {
      const price = formatTaka(item.price)
      lines.push(`• ${productName(item)}${price ? ` — ${price}` : ''}`)
    })
  }
  lines.push('')
  lines.push(`🚚 ${delivery}`)
  lines.push('✅ অর্ডার কনফার্ম করতে আমাদের টিম আপনাকে কল করবে')
  if (style === 2) lines.push('', 'কমেন্টে জানান আপনার পছন্দ কোনটি! 👇')
  lines.push('', `🔗 সব দেখুন: ${link}`)
  if (phone) lines.push(`📞 ${phone}`)
  lines.push('', tags)
  return joinLines(lines)
}

const trustCaption = ({ settings, variant = 0, seed = 0 }) => {
  const phone = cleanPhone(settings)
  const free = freeDeliveryLine(settings)
  const style = Math.abs(Math.trunc(Number(variant) || 0)) % 4
  const tags = hashtagsFor({ seed: seed + style * 7, limit: 8 })
  const lines = []

  if (style === 0) {
    lines.push('🚚 ডেলিভারি ও অর্ডার নিয়ে যা জানা দরকার', '')
    lines.push('✔️ সারা বাংলাদেশে হোম ডেলিভারি')
    lines.push('✔️ ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দিন')
    if (free) lines.push(`✔️ ${free}`)
    lines.push('✔️ অর্ডার কনফার্ম করতে আমাদের টিম আপনাকে কল করবে')
    lines.push('✔️ কনফার্ম হলে পণ্য প্যাক করে কুরিয়ারে পাঠানো হয়')
    lines.push('', '🛒 কীভাবে অর্ডার করবেন?')
    lines.push('১. পছন্দের পণ্য বেছে নিন')
    lines.push('২. "কার্টে যোগ করুন" চাপুন')
    lines.push('৩. নাম, ঠিকানা ও মোবাইল নম্বর দিয়ে "অর্ডার নিশ্চিত করুন" চাপুন')
    lines.push('', `🛒 অর্ডার করুন: ${ORIGIN}/shop`)
    if (phone) lines.push(`📞 ${phone}`)
  } else if (style === 1) {
    lines.push('✅ কেন Kinile.com থেকে কিনবেন?', '')
    lines.push(
      'প্রতিদিনের প্রয়োজন থেকে উপহারের আইটেম — নানা পণ্য পাচ্ছেন এক জায়গায়।'
    )
    lines.push('')
    lines.push('• ১০০% অরিজিনাল পণ্য')
    lines.push('• সারা বাংলাদেশে হোম ডেলিভারি')
    lines.push('• ক্যাশ অন ডেলিভারি সুবিধা — পণ্য হাতে পেয়ে টাকা দিন')
    lines.push('• অর্ডার ও সহায়তায় সবসময় পাশে')
    if (free) lines.push(`• ${free}`)
    lines.push('')
    lines.push('🛍️ ক্যাটাগরি অনুযায়ী পছন্দের পণ্য খুঁজে নিন, তারপর সহজে অর্ডার করুন।')
    lines.push('', `🔗 দেখুন: ${ORIGIN}/shop`)
    if (phone) lines.push(`📞 ${phone}`)
  } else if (style === 2) {
    lines.push('📞 সাহায্য দরকার?', '')
    lines.push(
      'পণ্য সম্পর্কে জানতে, অর্ডার করতে বা অর্ডার সংক্রান্ত কোনো প্রশ্ন থাকলে আমাদের সাথে যোগাযোগ করুন। আমাদের টিম আপনাকে সাহায্য করবে।'
    )
    lines.push('')
    lines.push('আমরা যেসব বিষয়ে সহায়তা করি:')
    lines.push('• পণ্য, দাম ও স্টক সম্পর্কে তথ্য')
    lines.push('• অর্ডার করার ধাপে সহায়তা')
    lines.push('• ডেলিভারি ও ক্যাশ অন ডেলিভারি সংক্রান্ত প্রশ্ন')
    lines.push('• অর্ডার সংক্রান্ত যেকোনো সমস্যা')
    lines.push('')
    if (phone) lines.push(`☎️ ${phone}`)
    lines.push(`🔗 ভিজিট করুন: ${ORIGIN}`)
    lines.push(`🛒 অর্ডার করুন: ${ORIGIN}/shop`)
  } else {
    lines.push('🛍️ Kinile.com-এ কী কী পাচ্ছেন?', '')
    lines.push(
      'প্রতিদিনের প্রয়োজন থেকে উপহারের আইটেম — নানা পণ্য এক জায়গায়। পছন্দের পণ্যটি বেছে নিয়ে ঘরে পেতে অর্ডার করুন।'
    )
    lines.push('')
    lines.push('• ১০০% অরিজিনাল পণ্য')
    lines.push('• ক্যাশ অন ডেলিভারি')
    lines.push('• সারা বাংলাদেশে হোম ডেলিভারি')
    if (free) lines.push(`• ${free}`)
    lines.push('• অর্ডার কনফার্ম করতে আমাদের টিম কল করে')
    lines.push('', '🛒 কীভাবে অর্ডার করবেন?')
    lines.push('১. পণ্য বেছে নিয়ে "কার্টে যোগ করুন" চাপুন')
    lines.push('২. নাম, ঠিকানা ও মোবাইল নম্বর দিয়ে "অর্ডার নিশ্চিত করুন" চাপুন')
    lines.push('', `🔗 দেখে নিন: ${ORIGIN}/shop`)
    if (phone) lines.push(`📞 ${phone}`)
  }

  lines.push('', tags)
  return joinLines(lines)
}

const guideCaption = ({ settings, variant = 0, seed = 0 }) => {
  const phone = cleanPhone(settings)
  const free = freeDeliveryLine(settings)
  const style = Math.abs(Math.trunc(Number(variant) || 0)) % 2
  const tags = hashtagsFor({ seed: seed + style * 7, limit: 8 })
  const lines = []

  if (style === 0) {
    lines.push('🛒 কীভাবে অর্ডার করবেন? মাত্র ৩ ধাপে', '')
    lines.push('১️⃣ পছন্দের পণ্য বেছে নিন এবং "কার্টে যোগ করুন" চাপুন')
    lines.push('২️⃣ চেকআউটে নাম, মোবাইল নম্বর ও সম্পূর্ণ ঠিকানা সঠিকভাবে দিন')
    lines.push(
      '৩️⃣ "অর্ডার নিশ্চিত করুন" চাপুন — আমাদের টিম কল করে অর্ডার কনফার্ম করবে'
    )
    lines.push('', '📦 অর্ডার করার সময় খেয়াল রাখুন:')
    lines.push('• মোবাইল নম্বরটি সচল রাখুন, যাতে আমাদের টিম কল করতে পারে')
    lines.push('• পণ্য হাতে পেয়ে টাকা দিন (ক্যাশ অন ডেলিভারি)')
    lines.push('• সারা বাংলাদেশে হোম ডেলিভারি')
    if (free) lines.push(`• ${free}`)
  } else {
    lines.push('📦 অর্ডার দেওয়ার পর কী হয়?', '')
    lines.push(
      '১. আপনি অর্ডার নিশ্চিত করার পর আমাদের টিম কল করে অর্ডারটি কনফার্ম করবে'
    )
    lines.push('২. কনফার্ম হলে পণ্য প্যাক করে কুরিয়ারে পাঠানো হয়')
    lines.push('৩. পণ্য হাতে পেয়ে টাকা পরিশোধ করবেন (ক্যাশ অন ডেলিভারি)')
    lines.push('৪. পণ্য নিয়ে কোনো সমস্যা হলে আমাদের সাথে যোগাযোগ করুন')
    lines.push('')
    lines.push(
      '💡 টিপস: অর্ডারের সময় সঠিক মোবাইল নম্বর ও সম্পূর্ণ ঠিকানা দিলে অর্ডার দ্রুত প্রসেস হয়।'
    )
    lines.push('')
    lines.push('🚚 সারা বাংলাদেশে হোম ডেলিভারি')
    if (free) lines.push(`✅ ${free}`)
  }

  lines.push('', `🔗 অর্ডার করুন: ${ORIGIN}/shop`)
  if (phone) lines.push(`📞 ${phone}`)
  lines.push('', tags)
  return joinLines(lines)
}

const engageCaption = ({
  mode,
  first,
  second,
  seed = 0,
  firstItems = [],
  secondItems = [],
  firstBlurb = '',
  secondBlurb = '',
}) => {
  const tags = hashtagsFor({ seed, limit: 8 })
  const lines = []

  if (mode === 'category') {
    lines.push('আপনার পছন্দ কোনটি? 🤔', '')
    lines.push(`${categoryName(first)} নাকি ${categoryName(second)}?`)
    lines.push('')
    lines.push(
      'দুটো ক্যাটাগরি থেকেই কিছু জনপ্রিয় অপশন দেখে নিন, তারপর কমেন্টে জানান আপনার পছন্দ!'
    )
    if (firstItems.length) {
      lines.push('')
      lines.push(
        `🅰️ ${categoryName(first)}: ${firstItems
          .slice(0, 2)
          .map((item) => productName(item))
          .join(', ')}`
      )
    }
    if (secondItems.length) {
      lines.push(
        `🅱️ ${categoryName(second)}: ${secondItems
          .slice(0, 2)
          .map((item) => productName(item))
          .join(', ')}`
      )
    }
    lines.push('')
    lines.push('কমেন্টে ১ বা ২ লিখে জানান আপনার পছন্দ! 👇')
    lines.push('', `🛒 সব পণ্য দেখুন: ${ORIGIN}/shop`)
  } else {
    const firstPrice = formatTaka(first?.price)
    const secondPrice = formatTaka(second?.price)
    lines.push('এই দুটোর মধ্যে কোনটা আপনার পছন্দ? 👇', '')
    lines.push(`১️⃣ ${productName(first)}${firstPrice ? ` — ${firstPrice}` : ''}`)
    if (firstBlurb) lines.push(`   ${firstBlurb}`)
    lines.push('')
    lines.push(
      `২️⃣ ${productName(second)}${secondPrice ? ` — ${secondPrice}` : ''}`
    )
    if (secondBlurb) lines.push(`   ${secondBlurb}`)
    lines.push('')
    lines.push('দুটোর বিস্তারিত দেখুন:')
    lines.push(`1️⃣ ${ORIGIN}${productPath(first)}`)
    lines.push(`2️⃣ ${ORIGIN}${productPath(second)}`)
    lines.push('')
    lines.push('কমেন্টে ১ বা ২ লিখে জানান আপনার পছন্দ! 👇')
    lines.push('', `🛒 সব পণ্য দেখুন: ${ORIGIN}/shop`)
  }

  lines.push('', tags)
  return joinLines(lines)
}

const makePost = (now, index, data) => {
  const imageUrls = Array.isArray(data.imageUrls)
    ? data.imageUrls.filter(Boolean)
    : data.imageUrl
      ? [data.imageUrl]
      : []
  return {
    id: `sp_${now.getTime().toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    kind: data.kind,
    status: 'scheduled',
    scheduledAt: data.scheduledAt,
    caption: String(data.caption || '').trim(),
    imageUrl: data.imageUrl || imageUrls[0] || '',
    imageUrls,
    link: data.link || '',
    productId: data.productId || '',
    productName: data.productName || '',
    category: data.category || '',
    createdAt: now.toISOString(),
    attempts: 0,
    error: '',
    fbPostId: '',
    postedAt: '',
    retryAfter: '',
  }
}

// 12-slot content rhythm: mostly promotional but interleaved with tips,
// questions and ordering guides so the page does not look like a catalogue.
const KIND_PATTERN = [
  'product',
  'category',
  'offer',
  'product',
  'trust',
  'new',
  'offer',
  'category',
  'product',
  'engage',
  'gift',
  'guide',
]

const FALLBACK_CHAINS = {
  product: ['product', 'category', 'trust', 'guide'],
  category: ['category', 'product', 'trust', 'guide'],
  offer: ['offer', 'product', 'category', 'trust', 'guide'],
  new: ['new', 'product', 'category', 'trust', 'guide'],
  gift: ['gift', 'product', 'category', 'trust', 'guide'],
  engage: ['engage', 'trust', 'product', 'category', 'guide'],
  trust: ['trust', 'guide'],
  guide: ['guide', 'trust'],
}

const PRODUCT_KINDS = ['product', 'offer', 'new', 'gift']

export const buildSocialPlan = ({
  products = [],
  categories = [],
  settings = {},
  existingPosts = [],
  now = new Date(),
  days = DEFAULT_SOCIAL_SETTINGS.days,
  postsPerDay = DEFAULT_SOCIAL_SETTINGS.postsPerDay,
} = {}) => {
  const safeDays = Math.min(14, Math.max(1, Math.floor(Number(days) || 7)))
  const perDay = Math.min(4, Math.max(1, Math.floor(Number(postsPerDay) || 2)))
  const times = slotTimesFor(perDay)

  const existing = Array.isArray(existingPosts) ? existingPosts.filter(Boolean) : []
  const slotKey = (iso) => {
    const time = new Date(iso).getTime()
    return Number.isFinite(time) ? Math.floor(time / (10 * 60 * 1000)) : null
  }
  const occupiedSlots = new Set()
  existing.forEach((post) => {
    if (post.status !== 'scheduled' || !post.scheduledAt) return
    const key = slotKey(post.scheduledAt)
    if (key != null) occupiedSlots.add(key)
  })

  const slots = []
  for (let day = 0; day < safeDays; day += 1) {
    for (const time of times) {
      const iso = slotIso(now, day, time)
      if (new Date(iso).getTime() <= now.getTime() + 60 * 1000) continue
      const key = slotKey(iso)
      if (occupiedSlots.has(key)) continue
      occupiedSlots.add(key)
      slots.push(iso)
    }
  }
  if (slots.length === 0) return []

  const productList = (Array.isArray(products) ? products : []).filter(
    (product) =>
      product &&
      !product.hidden &&
      (product.name || product.name_bn) &&
      productImage(product)
  )

  const recentCutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000
  const recentCategoryCutoff = now.getTime() - 14 * 24 * 60 * 60 * 1000
  const usedProductIds = new Set()
  const usedCategorySlugs = new Set()
  existing.forEach((post) => {
    const when = new Date(post.scheduledAt || post.postedAt || post.createdAt || 0).getTime()
    if (!Number.isFinite(when) || when < recentCutoff) return
    if (post.productId) usedProductIds.add(String(post.productId))
    if (post.kind === 'category' && post.category && when >= recentCategoryCutoff) {
      usedCategorySlugs.add(String(post.category))
    }
  })

  const rawCategories = (Array.isArray(categories) ? categories : []).filter(
    (category) => category && !category.hidden && category.slug
  )
  const categoryProducts = new Map()
  productList.forEach((product) => {
    const slug = String(product.category || '').trim()
    if (!slug) return
    if (!categoryProducts.has(slug)) categoryProducts.set(slug, [])
    categoryProducts.get(slug).push(product)
  })
  const categoryList = rawCategories.filter(
    (category) => (categoryProducts.get(String(category.slug)) || []).length > 0
  )
  const categoryNameBySlug = new Map(
    rawCategories.map((category) => [String(category.slug), categoryName(category)])
  )

  const offers = productList
    .filter((product) => discountPercent(product) > 0)
    .sort((a, b) => discountPercent(b) - discountPercent(a))

  const nowMs = now.getTime()
  const isNewProduct = (product) => {
    const badges = Array.isArray(product?.badges)
      ? product.badges.map((badge) => String(badge).toLowerCase())
      : []
    if (badges.some((badge) => badge.includes('new'))) return true
    const created = new Date(product?.createdAt || product?.updatedAt || 0).getTime()
    return Number.isFinite(created) && created > 0 && nowMs - created <= NEW_ARRIVAL_WINDOW_MS
  }
  const newProducts = productList
    .filter(isNewProduct)
    .sort(
      (a, b) =>
        (new Date(b.createdAt || 0).getTime() || 0) -
        (new Date(a.createdAt || 0).getTime() || 0)
    )

  const regularProducts = [...productList].sort((a, b) => {
    const aNew = String(a.badges?.[0] || '').toLowerCase() === 'new arrival' ? 1 : 0
    const bNew = String(b.badges?.[0] || '').toLowerCase() === 'new arrival' ? 1 : 0
    if (aNew !== bNew) return bNew - aNew
    const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0
    const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0
    return bTime - aTime
  })

  const makeRotator = (list) => ({ list: [...list], index: 0 })
  const hasUnused = (rotator, usedSet) =>
    rotator.list.some((item) => !usedSet.has(String(item.id)))
  const takeProduct = (rotator, usedSet, allowReuse = true) => {
    if (!rotator.list.length) return null
    for (let step = 0; step < rotator.list.length; step += 1) {
      const candidate = rotator.list[(rotator.index + step) % rotator.list.length]
      if (usedSet.has(String(candidate.id))) continue
      rotator.index = (rotator.index + step + 1) % rotator.list.length
      usedSet.add(String(candidate.id))
      return candidate
    }
    if (!allowReuse) return null
    const fallback = rotator.list[rotator.index % rotator.list.length]
    rotator.index = (rotator.index + 1) % rotator.list.length
    return fallback
  }
  const takeCategory = (rotator, usedSet) => {
    if (!rotator.list.length) return null
    for (let step = 0; step < rotator.list.length; step += 1) {
      const candidate = rotator.list[(rotator.index + step) % rotator.list.length]
      if (usedSet.has(String(candidate.slug))) continue
      rotator.index = (rotator.index + step + 1) % rotator.list.length
      usedSet.add(String(candidate.slug))
      return candidate
    }
    const candidate = rotator.list[rotator.index % rotator.list.length]
    rotator.index = (rotator.index + 1) % rotator.list.length
    return candidate
  }

  const productRotator = makeRotator(regularProducts)
  const offerRotator = makeRotator(offers)
  const newRotator = makeRotator(newProducts)
  const categoryRotator = makeRotator(categoryList)

  const heroImage = (() => {
    const slides = settings?.siteContent?.heroSlides
    for (const slide of Array.isArray(slides) ? slides : []) {
      const image = String(slide?.image || '').trim()
      if (image && /^https?:\/\//i.test(image)) return image
    }
    return ''
  })()
  const infoImage = heroImage || productImage(productList[0], 0) || ''

  const available = (kind) => {
    switch (kind) {
      case 'product':
      case 'gift':
        return productList.length > 0
      case 'category':
        return categoryList.length > 0
      case 'offer':
        return offers.length > 0 && hasUnused(offerRotator, usedProductIds)
      case 'new':
        return newProducts.length > 0 && hasUnused(newRotator, usedProductIds)
      case 'engage':
        return categoryList.length >= 2 || productList.length >= 2
      case 'trust':
      case 'guide':
        return true
      default:
        return false
    }
  }

  const chooseKind = (desired, lastKind) => {
    const chain = FALLBACK_CHAINS[desired] || [desired]
    const direct = chain.find((kind) => kind !== lastKind && available(kind))
    if (direct) return direct
    const preferred = [
      'product',
      'category',
      'offer',
      'new',
      'gift',
      'trust',
      'engage',
      'guide',
    ]
    const alternative = preferred.find((kind) => kind !== lastKind && available(kind))
    if (alternative) return alternative
    return chain.find((kind) => available(kind)) || 'trust'
  }

  // Continue the content rhythm from the posts already in the queue instead of
  // restarting the pattern on every fill.
  const firstSlotMs = new Date(slots[0]).getTime()
  const scheduledExisting = existing
    .filter((post) => post.status === 'scheduled' && post.scheduledAt)
    .sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    )
  const before = scheduledExisting.filter(
    (post) => new Date(post.scheduledAt).getTime() < firstSlotMs
  )
  let lastKind = before.length
    ? String(before[before.length - 1].kind || '')
    : ''
  const rotationBase = existing.length
  const usedBlurbs = new Set()
  // Per-kind counters keep each caption layout rotating in order, independent
  // of the slot position (the 12-slot pattern alone would otherwise align with
  // layout counts and keep repeating the same variant).
  const kindCounts = {}
  existing.forEach((post) => {
    const kind = String(post.kind || '')
    if (!kind) return
    kindCounts[kind] = (kindCounts[kind] || 0) + 1
  })

  const posts = []
  let index = 0

  for (const scheduledAt of slots) {
    const slotSeed = rotationBase + index
    const desired = KIND_PATTERN[slotSeed % KIND_PATTERN.length]
    const chosenKind = chooseKind(desired, lastKind)
    // Decouple visual rotations (CTA style, hashtags, image pick) from the
    // slot arithmetic so every kind sees a varied mix.
    const seed = hashSeed(`${slotSeed}:${chosenKind}`)
    let post = null

    if (chosenKind === 'category') {
      const category = takeCategory(categoryRotator, usedCategorySlugs)
      if (category) {
        const slug = String(category.slug)
        const allItems = categoryProducts.get(slug) || []
        const start = Math.abs(seed) % Math.max(1, allItems.length)
        const items = Array.from(
          { length: Math.min(6, allItems.length) },
          (_, itemIndex) => allItems[(start + itemIndex) % allItems.length]
        )
        const imageSeed = hashSeed(`${slug}:${seed}`)
        const images = categoryPostImages(category, items, imageSeed)
        post = makePost(now, index, {
          kind: 'category',
          scheduledAt,
          caption: categoryCaption({
            category,
            items,
            settings,
            variant: kindCounts.category || 0,
            seed,
          }),
          imageUrl: images[0] || '',
          imageUrls: images,
          link: `${ORIGIN}/collections/${encodeURIComponent(slug)}`,
          category: slug,
        })
      }
    }

    if (!post && PRODUCT_KINDS.includes(chosenKind)) {
      let product = null
      let actualKind = chosenKind
      if (chosenKind === 'offer') {
        product = takeProduct(offerRotator, usedProductIds, false)
      } else if (chosenKind === 'new') {
        product = takeProduct(newRotator, usedProductIds, false)
      } else {
        product = takeProduct(productRotator, usedProductIds, true)
      }
      if (!product && chosenKind !== 'product') {
        product = takeProduct(productRotator, usedProductIds, true)
        actualKind = 'product'
      }
      if (product) {
        const imageSeed = hashSeed(`${product.id}:${seed}`)
        const images = productImages(product, imageSeed)
        post = makePost(now, index, {
          kind: actualKind,
          scheduledAt,
          caption: productCaption({
            product,
            settings,
            kind: actualKind,
            variant: kindCounts[actualKind] || 0,
            seed,
            categoryLabel:
              categoryNameBySlug.get(String(product.category || '')) || '',
            blurb: productBlurb(product, usedBlurbs),
            features: productFeatures(
              product,
              hashSeed(`feat:${product.id}:${seed}`)
            ),
          }),
          imageUrl: images[0] || '',
          imageUrls: images,
          link: `${ORIGIN}${productPath(product)}`,
          productId: String(product.id ?? ''),
          productName: productName(product),
          category: String(product.category || ''),
        })
      }
    }

    if (!post && chosenKind === 'engage') {
      const canCategory = categoryList.length >= 2
      const canProduct = productList.length >= 2
      const variant = kindCounts.engage || 0
      const useCategory = canCategory && (!canProduct || variant % 2 === 0)
      if (useCategory) {
        const firstIndex = Math.abs(seed) % categoryList.length
        const secondIndex =
          (firstIndex + 1 + (Math.abs(seed) % (categoryList.length - 1))) %
          categoryList.length
        const first = categoryList[firstIndex]
        const second = categoryList[secondIndex]
        const firstAll = categoryProducts.get(String(first.slug)) || []
        const secondAll = categoryProducts.get(String(second.slug)) || []
        const images = combineImages(
          [
            firstAll.flatMap((item) => productImages(item, 0)),
            secondAll.flatMap((item) => productImages(item, 0)),
          ],
          hashSeed(`engage:${first.slug}:${second.slug}:${seed}`)
        )
        if (images.length === 0 && infoImage) images.push(infoImage)
        post = makePost(now, index, {
          kind: 'engage',
          scheduledAt,
          caption: engageCaption({
            mode: 'category',
            first,
            second,
            seed,
            firstItems: firstAll.slice(0, 2),
            secondItems: secondAll.slice(0, 2),
          }),
          imageUrl: images[0] || '',
          imageUrls: images,
          link: `${ORIGIN}/shop`,
        })
      } else if (canProduct) {
        const first = takeProduct(productRotator, usedProductIds, true)
        const second = takeProduct(productRotator, usedProductIds, true)
        if (first && second && String(first.id) !== String(second.id)) {
          const firstBlurb = truncateText(
            cleanDescription(
              first.description_bn || first.description || first.short_bn || ''
            ),
            140
          )
          const secondBlurb = truncateText(
            cleanDescription(
              second.description_bn || second.description || second.short_bn || ''
            ),
            140
          )
          const images = combineImages(
            [
              productImages(first, hashSeed(`${first.id}:${seed}`)),
              productImages(second, hashSeed(`${second.id}:${seed}`)),
            ],
            hashSeed(`duel:${first.id}:${second.id}:${seed}`)
          )
          post = makePost(now, index, {
            kind: 'engage',
            scheduledAt,
            caption: engageCaption({
              mode: 'product',
              first,
              second,
              seed,
              firstBlurb,
              secondBlurb,
            }),
            imageUrl: images[0] || '',
            imageUrls: images,
            link: `${ORIGIN}/shop`,
          })
        }
      }
    }

    if (!post && (chosenKind === 'trust' || chosenKind === 'guide')) {
      const actualKind = chosenKind
      const variant = kindCounts[actualKind] || 0
      post = makePost(now, index, {
        kind: actualKind,
        scheduledAt,
        caption:
          actualKind === 'guide'
            ? guideCaption({ settings, variant, seed })
            : trustCaption({ settings, variant, seed }),
        imageUrl: infoImage,
        imageUrls: infoImage ? [infoImage] : [],
        link: `${ORIGIN}/shop`,
      })
    }

    if (!post) {
      // Last-resort fallback so a slot is never left empty because a data
      // source (offers, categories, products) ran out.
      const actualKind = chosenKind === 'guide' ? 'guide' : 'trust'
      const variant = kindCounts[actualKind] || 0
      post = makePost(now, index, {
        kind: actualKind,
        scheduledAt,
        caption:
          actualKind === 'guide'
            ? guideCaption({ settings, variant, seed })
            : trustCaption({ settings, variant, seed }),
        imageUrl: infoImage,
        imageUrls: infoImage ? [infoImage] : [],
        link: `${ORIGIN}/shop`,
      })
    }

    if (post) {
      posts.push(post)
      lastKind = String(post.kind || '')
      kindCounts[lastKind] = (kindCounts[lastKind] || 0) + 1
      index += 1
    }
  }

  return posts
}
