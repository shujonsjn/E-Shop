// Shared ResellerHub BD helpers. This module is deliberately free of browser
// and Node APIs so the storefront, the admin panel and the Vercel cron function
// all merge supplier data in exactly the same way.

import { deriveSizes, normalizeColors } from './variants-core.js'
import { categoryNameBn } from './category-translations.js'

export const RESELLERHUB_SOURCE = Object.freeze({
  key: 'resellerhub',
  label: 'ResellerHub',
  site: 'resellerhubbd.com',
  siteUrl:
    'https://resellerhubbd.com/reseller/products?cat=&page=1&per=21&q=&sub=&subsub=&tf=all',
})

export const RESELLERHUB_CATEGORIES = [
  {
    slug: 'women-fashion',
    name: "Women's Fashion",
    name_bn: 'নারী ফ্যাশন',
  },
  {
    slug: 'men-fashion',
    name: "Men's Fashion",
    name_bn: 'পুরুষ ফ্যাশন',
  },
  {
    slug: 'gadgets-electronics',
    name: 'Gadget & Electronics',
    name_bn: 'গ্যাজেট ও ইলেকট্রনিক্স',
  },
  {
    slug: 'winter-collection',
    name: 'Winter Collection',
    name_bn: 'শীতকালীন কালেকশন',
  },
  {
    slug: 'kids',
    name: 'Kids',
    name_bn: 'শিশু',
  },
  {
    slug: 'home-lifestyle',
    name: 'Home & Lifestyle',
    name_bn: 'হোম ও লাইফস্টাইল',
  },
  {
    slug: 'special-products',
    name: 'Special Products',
    name_bn: 'বিশেষ পণ্য',
  },
]

const CATEGORY_BY_NAME = new Map(
  RESELLERHUB_CATEGORIES.map((category) => [category.name.toLowerCase(), category])
)

export const PRODUCT_ID_BASE = 9000000
export const PRODUCT_DESCRIPTION_LIMIT = 1600

// ResellerHub's public catalogue opens product details in an on-page modal, so
// there is no stable per-product URL. Searching the public catalogue by the
// exact supplier product name opens that one product, and clicking its card
// shows the supplier's own details, photos and price. This is the closest
// honest "source product" link available from the supplier feed.
export const sourceProductUrl = (name) => {
  const query = String(name || '').trim()
  return query
    ? `https://resellerhubbd.com/products?q=${encodeURIComponent(query)}`
    : RESELLERHUB_SOURCE.siteUrl
}

export const productIdForSupplier = (supplierId) => {
  const numeric = Number(String(supplierId ?? '').replace(/\D/g, ''))
  return Number.isFinite(numeric) && numeric > 0 ? PRODUCT_ID_BASE + numeric : null
}

export const slugify = (value) =>
  String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)

export const normalizeName = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, '')

const decodeEntities = (value) =>
  String(value ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;|&mdash;/g, '—')
    .replace(/&hellip;/g, '…')

export const cleanText = (value, limit = PRODUCT_DESCRIPTION_LIMIT) => {
  const text = decodeEntities(
    decodeEntities(value)
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<\/(p|div|li|h\d|tr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/thank you for reading this post,?\s*don'?t forget to subscribe!?/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
  return limit > 0 ? text.slice(0, limit).trim() : text
}

export const cleanName = (value, fallback = 'Product') => {
  const text = cleanText(value, 220)
    .replace(/\(0 reviews?\)/gi, ' ')
    .replace(/\s*\|\s*resellerhub\s*bd?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text || fallback
}

export function categoryForName(name) {
  const key = String(name || '').trim().toLowerCase()
  return (
    CATEGORY_BY_NAME.get(key) ||
    RESELLERHUB_CATEGORIES.find((category) => key.includes(category.name.toLowerCase())) ||
    CATEGORY_BY_NAME.get('special products')
  )
}

export function normalizeFeedProduct(raw) {
  const supplierId = String(raw?.id ?? raw?.supplierId ?? '').trim()
  const name = cleanName(raw?.name || raw?.title, `Product ${supplierId || ''}`.trim())
  const imageList = Array.isArray(raw?.images)
    ? raw.images
    : Array.isArray(raw?.gallery)
      ? raw.gallery
      : []
  const images = [...new Set([...imageList, raw?.image].filter(Boolean).map((image) => String(image)))]
  const price = Math.max(0, Math.round(Number(raw?.customerPrice ?? raw?.price) || 0))
  const buyPrice = Math.max(
    0,
    Math.round(Number(raw?.resellerPrice ?? raw?.cost ?? raw?.buyPrice) || 0)
  )
  const stock = Math.max(0, Math.round(Number(raw?.stock) || 0))
  const section = String(raw?.section || raw?.sub || '').trim()
  const subSection = String(raw?.subSection || raw?.subsub || raw?.sub_sub || '').trim()
  const description = cleanText(raw?.description || '')

  return {
    supplierId,
    name,
    slug: slugify(name) || `product-${supplierId || 'resellerhub'}`,
    price,
    buyPrice,
    stock,
    images,
    category: String(raw?.category || '').trim(),
    section,
    subSection,
    sku: String(raw?.sku || '').trim(),
    description,
    sizes: deriveSizes({ name, description }),
    colors: normalizeColors(raw?.colors),
  }
}

const supplierImportSource = (at, path = 'api/v1/products') => ({
  key: RESELLERHUB_SOURCE.key,
  label: RESELLERHUB_SOURCE.label,
  site: RESELLERHUB_SOURCE.site,
  siteUrl: RESELLERHUB_SOURCE.siteUrl,
  path,
  at,
})

const buildProduct = (raw, { id, slug, now, path }) => {
  const category = categoryForName(raw.category)
  const sectionSlug = slugify(raw.section || raw.subSection) || 'general'
  const sectionName = raw.section || raw.subSection || 'General'
  return {
    id,
    createdAt: now,
    name: raw.name,
    name_bn: raw.name,
    slug,
    category: category.slug,
    subcategory: sectionSlug,
    brand: '',
    unit: '',
    price: raw.price,
    buyPrice: raw.buyPrice,
    oldPrice: 0,
    stock: raw.stock,
    badges: [],
    featured: false,
    top: false,
    rating: 0,
    reviewCount: 0,
    sold: 0,
    images: raw.images,
    image: raw.images[0] || '',
    gallery: raw.images,
    description: raw.description,
    description_bn: raw.description,
    sizes: raw.sizes,
    sizesSource: 'supplier',
    colors: raw.colors,
    colorsSource: 'supplier',
    sourceSite: RESELLERHUB_SOURCE.site,
    sourceUrl: sourceProductUrl(raw.name),
    supplierId: raw.supplierId,
    supplierName: raw.name,
    supplierSku: raw.sku,
    supplierCategory: raw.category,
    supplierSection: sectionName,
    supplierSubSection: raw.subSection,
    importSource: supplierImportSource(now, path),
  }
}

const sameProductFields = (current, next) =>
  current.price === next.price &&
  Number(current.buyPrice ?? 0) === Number(next.buyPrice ?? 0) &&
  Number(current.oldPrice ?? 0) === Number(next.oldPrice ?? 0) &&
  Number(current.stock ?? 0) === Number(next.stock ?? 0) &&
  String(current.supplierId ?? '') === String(next.supplierId ?? '') &&
  String(current.sourceSite ?? '') === String(next.sourceSite ?? '') &&
  JSON.stringify(current.images || []) === JSON.stringify(next.images || []) &&
  JSON.stringify(current.sizes || []) === JSON.stringify(next.sizes || []) &&
  JSON.stringify(current.colors || []) === JSON.stringify(next.colors || [])

/**
 * Merge a supplier feed into the existing catalogue.
 *
 * Supplier-controlled fields (selling price, purchase price, stock, photos and
 * supplier ids) are refreshed. Everything the admin may have edited — name,
 * description, category, badges, featured flags — is preserved for products
 * that already exist.
 */
export function mergeFeedProducts(currentProducts, rawProducts, options = {}) {
  const current = Array.isArray(currentProducts) ? currentProducts : []
  const now = options.now || new Date().toISOString()
  const path = options.path || 'api/v1/products'
  const bySupplier = new Map()
  const bySlug = new Map()
  const byName = new Map()
  const byId = new Map()
  const usedSlugs = new Set()
  const usedIds = new Set()

  current.forEach((product) => {
    if (!product) return
    byId.set(String(product.id), product)
    if (product.supplierId) bySupplier.set(String(product.supplierId), product)
    if (product.slug) bySlug.set(String(product.slug), product)
    const nameKey = normalizeName(product.name)
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, product)
    if (product.slug) usedSlugs.add(String(product.slug))
    if (product.id != null) usedIds.add(String(product.id))
  })

  const added = []
  const updated = []
  const unchanged = []
  const nextById = new Map()

  // A product that already belongs to the supplier may only be matched by its
  // supplier id. Matching it by name/slug would collapse ResellerHub's many
  // colour/size variants (they often share one exact name) into one product.
  // Name/slug matching is reserved for products the admin added by hand.
  const manualOnly = (product) => (product && !product.supplierId ? product : null)

  for (const rawSource of Array.isArray(rawProducts) ? rawProducts : []) {
    const raw = normalizeFeedProduct(rawSource)
    if (!raw.supplierId || !raw.name || raw.price <= 0) continue

    const nameKey = normalizeName(raw.name)
    const existing =
      bySupplier.get(raw.supplierId) ||
      manualOnly(bySlug.get(raw.slug)) ||
      (nameKey ? manualOnly(byName.get(nameKey)) : null) ||
      null

    if (existing) {
      const previousImages = Array.isArray(existing.images) ? existing.images : []
      const isHosted = (src) =>
        typeof src === 'string' &&
        (src.startsWith('data:') ||
          src.startsWith('/') ||
          src.includes('/storage/v1/object/public/'))
      const previousHosted = previousImages.some(isHosted)
      // Once any catalogue artwork lives in our own Storage bucket, a later
      // supplier feed must not swap it back to hotlinked URLs. New supplier
      // photos are still appended and the image job copies them.
      let images =
        raw.images.length > previousImages.length ? raw.images : existing.images || []
      if (previousHosted) {
        images =
          raw.images.length > previousImages.length
            ? [
                ...previousImages,
                ...raw.images.filter((src) => !previousImages.includes(src)),
              ]
            : previousImages
      }
      // Products first imported from the bare API feed have no section, so
      // they were parked under a "General" child. A later import that does
      // carry the supplier section may fill that in; a real admin choice is
      // still preserved.
      const sectionSlug = slugify(raw.section || raw.subSection)
      const nextSubcategory =
        sectionSlug && (!existing.subcategory || existing.subcategory === 'general')
          ? sectionSlug
          : existing.subcategory
      // Sizes and colours stay supplier data until the admin edits them in the
      // product form. `sizesSource`/`colorsSource` = 'admin' means the admin
      // chose (or cleared) the list, so a later sync must not undo that choice.
      const nextSizes =
        existing.sizesSource === 'admin'
          ? Array.isArray(existing.sizes)
            ? existing.sizes
            : []
          : raw.sizes.length > 0
            ? raw.sizes
            : Array.isArray(existing.sizes)
              ? existing.sizes
              : []
      const nextColors =
        existing.colorsSource === 'admin'
          ? Array.isArray(existing.colors)
            ? existing.colors
            : []
          : raw.colors.length > 0
            ? raw.colors
            : Array.isArray(existing.colors)
              ? existing.colors
              : []
      // ResellerHub's API `price` is a fixed 1.8× markup over `cost`, not the
      // reseller's own "Customer / Retail" value. Overwriting the shop price
      // with it made prices jump unexpectedly, so an existing selling price is
      // kept and only the supplier cost/stock are refreshed. The admin can
      // change any price from the product form.
      const nextPrice = Number(existing.price) > 0 ? Number(existing.price) : raw.price
      const next = {
        ...existing,
        price: nextPrice,
        buyPrice: raw.buyPrice,
        oldPrice: 0,
        stock: raw.stock,
        images,
        image: images[0] || existing.image || '',
        gallery: images,
        subcategory: nextSubcategory,
        sizes: nextSizes,
        sizesSource: existing.sizesSource === 'admin' ? 'admin' : 'supplier',
        colors: nextColors,
        colorsSource: existing.colorsSource === 'admin' ? 'admin' : 'supplier',
        supplierId: raw.supplierId,
        // The supplier's own name is kept separately so an admin-renamed
        // product still links back to the exact supplier product.
        supplierName: existing.supplierName || raw.name,
        supplierSku: raw.sku || existing.supplierSku || '',
        supplierCategory: raw.category || existing.supplierCategory || '',
        supplierSection: raw.section || existing.supplierSection || '',
        supplierSubSection: raw.subSection || existing.supplierSubSection || '',
        sourceSite: RESELLERHUB_SOURCE.site,
        sourceUrl: sourceProductUrl(existing.supplierName || raw.name),
        importSource:
          existing.importSource && existing.importSource.key === RESELLERHUB_SOURCE.key
            ? existing.importSource
            : supplierImportSource(now, path),
      }
      nextById.set(String(next.id), next)
      bySupplier.set(raw.supplierId, next)
      if (next.slug) bySlug.set(String(next.slug), next)
      if (nameKey) byName.set(nameKey, next)
      if (sameProductFields(existing, next)) unchanged.push(existing)
      else updated.push(next)
      continue
    }

    let id = productIdForSupplier(raw.supplierId)
    if (id == null || usedIds.has(String(id))) {
      id = PRODUCT_ID_BASE + 100000 + Number(raw.supplierId)
    }
    if (!Number.isFinite(id) || usedIds.has(String(id))) id = `rh-${raw.supplierId}`

    let slug = raw.slug
    if (usedSlugs.has(slug)) slug = `${slug}-${raw.supplierId}`
    let suffix = 2
    while (usedSlugs.has(slug)) {
      slug = `${raw.slug}-${raw.supplierId}-${suffix}`
      suffix += 1
    }

    const product = buildProduct(raw, { id, slug, now, path })
    added.push(product)
    usedIds.add(String(id))
    usedSlugs.add(slug)
    byId.set(String(id), product)
    bySupplier.set(raw.supplierId, product)
    bySlug.set(slug, product)
    if (nameKey) byName.set(nameKey, product)
  }

  const existingOrder = current.map((product) => {
    if (!product) return product
    return nextById.get(String(product.id)) || product
  })

  return {
    products: [...added, ...existingOrder],
    added,
    updated,
    unchanged,
    total: existingOrder.length + added.length,
  }
}

/** Build the category rows and child filters used by the supplier catalogue. */
export function buildCategoryCatalog(rawProducts) {
  const used = new Map()
  RESELLERHUB_CATEGORIES.forEach((definition) => {
    used.set(definition.slug, {
      ...definition,
      image: '',
      children: new Map(),
    })
  })

  for (const rawSource of Array.isArray(rawProducts) ? rawProducts : []) {
    const raw = normalizeFeedProduct(rawSource)
    if (!raw.name) continue
    const definition = categoryForName(raw.category)
    const entry = used.get(definition.slug)
    if (!entry) continue
    if (!entry.image && raw.images[0]) entry.image = raw.images[0]
    const sectionName = raw.section || raw.subSection || 'General'
    const childSlug = slugify(sectionName) || 'general'
    if (!entry.children.has(childSlug)) {
      entry.children.set(childSlug, {
        slug: childSlug,
        name: sectionName,
        name_bn: categoryNameBn(sectionName, ''),
      })
    }
  }

  return [...used.values()].map((entry) => ({
    slug: entry.slug,
    name: entry.name,
    name_bn: entry.name_bn,
    image: entry.image,
    children: [...entry.children.values()].sort((a, b) => a.name.localeCompare(b.name)),
  }))
}

const childrenOf = (category) => {
  const source =
    (Array.isArray(category.children) && category.children.length > 0
      ? category.children
      : null) ||
    (Array.isArray(category.subcategoryList) && category.subcategoryList.length > 0
      ? category.subcategoryList
      : null) ||
    (Array.isArray(category.subcategories) ? category.subcategories : [])
  return source
    .filter(Boolean)
    .map((child) =>
      typeof child === 'string'
        ? { slug: slugify(child), name: child, name_bn: categoryNameBn(child, '') }
        : {
            ...child,
            slug: child.slug || slugify(child.name),
            name: child.name || child.slug || '',
            name_bn: categoryNameBn(child.name || child.slug || '', child.name_bn),
          }
    )
    .filter((child) => child.slug)
}

/** Add missing supplier categories/children without touching admin edits. */
export function mergeCategoryCatalog(currentCategories, catalogCategories) {
  const current = Array.isArray(currentCategories) ? currentCategories : []
  const merged = current.map((category) => {
    const next = {
      ...category,
      name_bn: categoryNameBn(category.name || category.slug || '', category.name_bn),
      children: childrenOf(category),
    }
    return next
  })
  let changed = merged.some((category, index) => {
    const original = current[index]
    if (!original) return true
    if (category.name_bn !== (original.name_bn || '')) return true
    const source =
      Array.isArray(original.children) && original.children.length > 0
        ? original.children
        : Array.isArray(original.subcategoryList) && original.subcategoryList.length > 0
          ? original.subcategoryList
          : Array.isArray(original.subcategories)
            ? original.subcategories
            : []
    return source.filter(Boolean).some((child) => {
      if (typeof child === 'string') return categoryNameBn(child, '') !== child
      return (
        categoryNameBn(child.name || child.slug || '', child.name_bn) !==
        (child.name_bn || '')
      )
    })
  })

  for (const root of Array.isArray(catalogCategories) ? catalogCategories : []) {
    if (!root || !root.slug) continue
    const existing = merged.find((category) => category.slug === root.slug)
    if (!existing) {
      const children = childrenOf(root)
      merged.push({
        id: Date.now() + merged.length,
        slug: root.slug,
        name: root.name || root.slug,
        name_bn: categoryNameBn(root.name || root.slug, root.name_bn),
        image: root.image || '',
        enabled: true,
        children,
        subcategoryList: children,
        subcategories: children.map((child) => child.name),
      })
      changed = true
      continue
    }

    const incomingChildren = childrenOf(root)
    let currentChildren = childrenOf(existing)
    // The bare API feed has no sections, so an earlier import could have added
    // a placeholder "General" child. Once the real supplier sections arrive,
    // drop that empty placeholder again.
    if (
      incomingChildren.length > 0 &&
      !incomingChildren.some((child) => child.slug === 'general')
    ) {
      const withoutGeneral = currentChildren.filter((child) => child.slug !== 'general')
      if (withoutGeneral.length !== currentChildren.length) {
        currentChildren = withoutGeneral
        existing.children = withoutGeneral
        existing.subcategoryList = withoutGeneral
        existing.subcategories = withoutGeneral.map((child) => child.name)
        changed = true
      }
    }
    const missing = incomingChildren.filter(
      (child) => child && child.slug && !currentChildren.some((item) => item.slug === child.slug)
    )
    if (missing.length > 0) {
      const next = [...currentChildren, ...missing]
      existing.children = next
      existing.subcategoryList = next
      existing.subcategories = next.map((child) => child.name)
      changed = true
    }
    if (!existing.image && root.image) {
      existing.image = root.image
      changed = true
    }
  }

  return changed ? merged : null
}

/** Count the products that belong to the supplier feed. */
export function countSupplierProducts(products) {
  return (Array.isArray(products) ? products : []).filter(
    (product) => product && product.supplierId && product.sourceSite === RESELLERHUB_SOURCE.site
  ).length
}
