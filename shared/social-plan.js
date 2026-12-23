// Builds a scheduled queue of Facebook Page posts from the store catalogue.
//
// The plan only fills empty time slots (default: 2 posts/day for the next 7
// days, Dhaka time) and avoids repeating the same product or category that is
// already queued or was posted recently. Captions are plain Bengali copy with
// the product price, delivery promise, order link and phone number so the
// admin can review/edit every post before it goes out.

import { productPath, stripHtml, titleFromSlug, truncateText } from './seo-core.js'

const ORIGIN = 'https://kinile.com'
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000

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

const formatTaka = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return ''
  return `৳${Math.round(number).toLocaleString('en-US')}`
}

const productName = (product) =>
  String(product?.name || product?.name_bn || '').trim() || 'Product'

const productImage = (product) => {
  const candidates = [product?.image, ...(Array.isArray(product?.gallery) ? product.gallery : [])]
  for (const candidate of candidates) {
    const value = String(candidate || '').trim()
    if (value && /^https?:\/\//i.test(value)) return value
  }
  return ''
}

// Catalogue descriptions come from different suppliers: some are HTML, some
// are markdown with headings and spec bullets. Turn them into one or two clean
// prose sentences so a Facebook caption never shows raw "## Product
// information" or "- Brand:" markup.
const cleanDescription = (raw) => {
  let text = String(raw ?? '').trim()
  if (!text) return ''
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

  const lines = text.split(/\r?\n+/)
  const prose = []
  lines.forEach((line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    if (/^#{1,6}\s/.test(trimmed)) return
    if (/^[-*•]\s+/.test(trimmed)) return
    if (/^(product information|পণ্যের তথ্য|description|বিবরণ)\s*[:：-]?\s*$/i.test(trimmed)) {
      return
    }
    const clean = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*•]\s+/, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/^(description|বিবরণ|বর্ণনা)\s*[:：-]\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (clean) prose.push(clean)
  })

  if (prose.length > 0) return prose.join(' ')
  return text
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const productBlurb = (product) => {
  const candidates = [
    product?.description_bn,
    product?.short_bn,
    product?.description,
    product?.short,
  ]
  for (const candidate of candidates) {
    const text = cleanDescription(candidate)
    if (text) return truncateText(text, 150)
  }
  return ''
}

const cleanPhone = (settings) =>
  String(
    settings?.callOrderNumber || settings?.sitePhone || settings?.whatsappNumber || ''
  ).trim()

const deliveryLine = (settings) => {
  const threshold = Number(settings?.freeDeliveryThreshold || 0)
  if (Number.isFinite(threshold) && threshold > 0) {
    return `${formatTaka(threshold)}+ অর্ডারে ফ্রি ডেলিভারি | ক্যাশ অন ডেলিভারি`
  }
  return 'সারা বাংলাদেশে হোম ডেলিভারি | ক্যাশ অন ডেলিভারি'
}

const hashtagsFor = ({ categoryTag = '' } = {}) => {
  const base = ['#Kinile', '#KinileBD', '#OnlineShoppingBangladesh', '#Bangladesh']
  const clean = String(categoryTag || '').replace(/[^a-zA-Z0-9\u0980-\u09FF]+/g, '')
  if (clean && clean.length <= 30 && !base.some((tag) => tag.toLowerCase() === `#${clean}`.toLowerCase())) {
    base.push(`#${clean}`)
  }
  return base.join(' ')
}

const discountPercent = (product) => {
  const price = Number(product?.price)
  const oldPrice = Number(product?.oldPrice)
  if (!(price > 0) || !(oldPrice > price)) return 0
  return Math.round(((oldPrice - price) / oldPrice) * 100)
}

const makePost = (now, index, data) => ({
  id: `sp_${now.getTime().toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`,
  kind: data.kind,
  status: 'scheduled',
  scheduledAt: data.scheduledAt,
  caption: String(data.caption || '').trim(),
  imageUrl: data.imageUrl || '',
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
})

const productCaption = ({ product, settings, kind }) => {
  const name = productName(product)
  const price = formatTaka(product?.price)
  const oldPrice = formatTaka(product?.oldPrice)
  const off = discountPercent(product)
  const blurb = productBlurb(product)
  const link = `${ORIGIN}${productPath(product)}`
  const phone = cleanPhone(settings)
  const categoryTag = product?.category || product?.brand || ''
  const lines = []

  if (kind === 'offer' && oldPrice && off > 0) {
    lines.push(`🔥 বিশেষ অফার! ${name}`)
    lines.push('')
    lines.push(`আগে ${oldPrice} — এখন মাত্র ${price} (${off}% ছাড়!)`)
    if (blurb) {
      lines.push('')
      lines.push(blurb)
    }
    lines.push('')
    lines.push(`🛒 অর্ডার করুন: ${link}`)
    if (phone) lines.push(`📞 ${phone}`)
    lines.push('⏳ সীমিত সময়ের অফার — স্টক থাকতেই নিন!')
  } else {
    lines.push(`✨ ${name}`)
    if (blurb) {
      lines.push('')
      lines.push(blurb)
    }
    lines.push('')
    if (price) lines.push(`💰 দাম: ${price}`)
    lines.push(`🚚 ${deliveryLine(settings)}`)
    lines.push(`🛒 অর্ডার করুন: ${link}`)
    if (phone) lines.push(`📞 ${phone}`)
  }

  lines.push('')
  lines.push(hashtagsFor({ categoryTag }))
  return lines.join('\n')
}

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
  const productById = new Map(productList.map((product) => [String(product.id), product]))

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

  const offers = productList
    .filter((product) => discountPercent(product) > 0)
    .sort((a, b) => discountPercent(b) - discountPercent(a))
  const regularProducts = [...productList].sort((a, b) => {
    const aNew = String(a.badges?.[0] || '').toLowerCase() === 'new arrival' ? 1 : 0
    const bNew = String(b.badges?.[0] || '').toLowerCase() === 'new arrival' ? 1 : 0
    if (aNew !== bNew) return bNew - aNew
    const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0
    const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0
    return bTime - aTime
  })

  const categoryList = (Array.isArray(categories) ? categories : []).filter(
    (category) => category && !category.hidden && category.slug
  )
  const categoryProducts = new Map()
  productList.forEach((product) => {
    const slug = String(product.category || '').trim()
    if (!slug) return
    if (!categoryProducts.has(slug)) categoryProducts.set(slug, [])
    categoryProducts.get(slug).push(product)
  })

  const makeRotator = (list) => ({ list: [...list], index: 0 })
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
    for (let step = 0; step < rotator.list.length; step += 1) {
      const candidate = rotator.list[(rotator.index + step) % rotator.list.length]
      const items = categoryProducts.get(String(candidate.slug)) || []
      if (items.length === 0) continue
      rotator.index = (rotator.index + step + 1) % rotator.list.length
      return candidate
    }
    return null
  }

  const productRotator = makeRotator(regularProducts)
  const offerRotator = makeRotator(offers)
  const categoryRotator = makeRotator(categoryList)
  const heroImage = (() => {
    const slides = settings?.siteContent?.heroSlides
    for (const slide of Array.isArray(slides) ? slides : []) {
      const image = String(slide?.image || '').trim()
      if (image && /^https?:\/\//i.test(image)) return image
    }
    return ''
  })()

  const usedCategoriesInBatch = new Set()
  const posts = []
  let index = 0

  for (const scheduledAt of slots) {
    let post = null
    const mode = index % 6

    if (mode === 5) {
      const phone = cleanPhone(settings)
      const lines = [
        '✅ কেন Kinile.com থেকে কিনবেন?',
        '',
        '• ১০০% অরিজিনাল পণ্য',
        '• সারা বাংলাদেশে দ্রুত হোম ডেলিভারি',
        '• ক্যাশ অন ডেলিভারি সুবিধা',
        '• অর্ডার ও সহায়তায় সবসময় পাশে',
        '',
        `🛒 এখনই ভিজিট করুন: ${ORIGIN}/shop`,
      ]
      if (phone) lines.push(`📞 ${phone}`)
      lines.push('')
      lines.push('#Kinile #KinileBD #OnlineShoppingBangladesh')
      post = makePost(now, index, {
        kind: 'trust',
        scheduledAt,
        caption: lines.join('\n'),
        imageUrl: heroImage || productImage(productList[0]) || '',
        link: `${ORIGIN}/shop`,
      })
    }

    if (!post && index % 3 === 1) {
      const category = takeCategory(categoryRotator, usedCategorySlugs)
      if (category) {
        const slug = String(category.slug)
        const items = (categoryProducts.get(slug) || []).slice(0, 4)
        const name =
          String(category.name || category.name_bn || '').trim() || titleFromSlug(slug)
        const categoryImage =
          (String(category.image || '').trim() && /^https?:\/\//i.test(String(category.image))) ?
            String(category.image)
          : productImage(items[0])
        const blurb = stripHtml(category.description || category.description_bn || '')
        const phone = cleanPhone(settings)
        const lines = [`🛍️ ${name} — বেছে নিন আপনার পছন্দের পণ্য`, '']
        if (blurb) {
          lines.push(truncateText(blurb, 140))
        } else {
          lines.push(
            `Kinile.com-এ ${name} ক্যাটাগরিতে পাচ্ছেন মানসম্মত পণ্য, দ্রুত হোম ডেলিভারিসহ।`
          )
        }
        if (items.length) {
          lines.push('')
          items.forEach((item) => {
            const price = formatTaka(item.price)
            lines.push(`• ${productName(item)}${price ? ` — ${price}` : ''}`)
          })
        }
        lines.push('')
        lines.push(`🔗 সব দেখুন: ${ORIGIN}/collections/${encodeURIComponent(slug)}`)
        if (phone) lines.push(`📞 ${phone}`)
        lines.push('')
        lines.push(hashtagsFor({ categoryTag: slug }))
        post = makePost(now, index, {
          kind: 'category',
          scheduledAt,
          caption: lines.join('\n'),
          imageUrl: categoryImage,
          link: `${ORIGIN}/collections/${encodeURIComponent(slug)}`,
          category: slug,
        })
        usedCategoriesInBatch.add(slug)
      }
    }

    if (!post) {
      let product = null
      let kind = 'product'
      if (index % 3 === 0 || offers.length === 0) {
        const offer = takeProduct(offerRotator, usedProductIds)
        if (offer) {
          product = offer
          kind = 'offer'
        }
      }
      if (!product) {
        product = takeProduct(productRotator, usedProductIds)
      }
      if (product) {
        post = makePost(now, index, {
          kind,
          scheduledAt,
          caption: productCaption({ product, settings, kind }),
          imageUrl: productImage(product),
          link: `${ORIGIN}${productPath(product)}`,
          productId: String(product.id ?? ''),
          productName: productName(product),
          category: String(product.category || ''),
        })
      }
    }

    if (post) {
      posts.push(post)
      index += 1
    }
  }

  return posts
}
