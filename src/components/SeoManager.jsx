import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useProducts } from '../context/ProductsContext'
import { useReview } from '../context/ReviewContext'
import { useSettings } from '../context/SettingsContext'
import { useLanguage } from '../i18n/LanguageContext'
import { getMergedBrands } from '../utils/mergeBrands'
import { getMergedCategories } from '../utils/mergeCategories'
import { isDemoAsset, isRealSocialUrl } from '../utils/media'
import {
  DEFAULT_OG_IMAGE_PATH,
  absoluteUrl,
  imageUrl,
  normalizePath,
  pickText,
  productPath,
  stripHtml,
  titleFromSlug,
  truncateText,
} from '../utils/seo'

const PAGES_STORAGE_KEY = 'gb_admin_pages'
const PUBLIC_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
const PRIVATE_ROBOTS = 'noindex, nofollow'
const NAV_ROBOTS = 'noindex, follow'

// Content page copy is a sizeable chunk that only `/page/:slug` routes need,
// so the storefront shell does not import it eagerly.
let defaultPagesPromise = null
const loadDefaultPages = () => {
  if (!defaultPagesPromise) {
    defaultPagesPromise = import('../data/pages')
      .then((module) => ({ pages: module.pages || {}, getPage: module.getPage }))
      .catch((error) => {
        defaultPagesPromise = null
        throw error
      })
  }
  return defaultPagesPromise
}

const toLines = (value) => (Array.isArray(value) ? value : value == null ? [] : [value])
const pickLines = (lang, en, bn) => {
  const primary = toLines(lang === 'bn' ? bn : en)
  const fallback = toLines(lang === 'bn' ? en : bn)
  return primary.length ? primary : fallback
}

const fillPageTokens = (value, settings) => {
  const charges = Array.isArray(settings.deliveryCharges) ? settings.deliveryCharges : []
  const chargeInside = charges.find((row) => /inside/i.test(row?.area || ''))?.charge
  const chargeOutside = charges.find((row) => /outside/i.test(row?.area || ''))?.charge
  const freeAt = Number(settings.freeDeliveryThreshold || 0)
  const money = (amount) =>
    Number.isFinite(Number(amount)) ? `৳${Number(amount)}` : ''
  return String(value ?? '')
    .replace(/\{\{site\}\}/g, settings.siteName || '')
    .replace(/\{\{phone\}\}/g, String(settings.callOrderNumber || settings.sitePhone || ''))
    .replace(/\{\{address\}\}/g, String(settings.siteAddress || ''))
    .replace(/\{\{email\}\}/g, settings.siteEmail || '__noemail__')
    .replace(/\{\{chargeInside\}\}/g, money(chargeInside))
    .replace(/\{\{chargeOutside\}\}/g, money(chargeOutside))
    .replace(/\{\{freeAt\}\}/g, freeAt > 0 ? money(freeAt) : '')
}

const collectPageText = (lines, settings) =>
  lines
    .map((line) => fillPageTokens(line, settings))
    .filter((line) => line && !line.includes('__noemail__'))
    .map((line) => stripHtml(line))
    .filter(Boolean)
    .join(' ')

const buildContactPoint = (settings) => {
  const telephone = String(settings.callOrderNumber || settings.sitePhone || '').trim()
  const email = String(settings.siteEmail || '').trim()
  if (!telephone && !email) return null
  return {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    ...(telephone ? { telephone } : {}),
    ...(email ? { email } : {}),
    areaServed: 'BD',
    availableLanguage: ['bn', 'en'],
  }
}

// Shipping rates come from the same admin-managed delivery charges used at
// checkout; transit windows follow the published Shipping policy.
const buildShippingDetails = (settings) => {
  const rows = Array.isArray(settings.deliveryCharges) ? settings.deliveryCharges : []
  return rows
    .map((row) => {
      const value = Number(row?.charge)
      if (!Number.isFinite(value) || value < 0) return null
      const area = String(row?.area || '')
      const inside = /inside/i.test(area)
      return {
        '@type': 'OfferShippingDetails',
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'BD',
          ...(inside ? { addressRegion: 'Dhaka' } : {}),
        },
        shippingRate: {
          '@type': 'MonetaryAmount',
          value,
          currency: 'BDT',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 1,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: inside ? 1 : 2,
            maxValue: inside ? 2 : 4,
            unitCode: 'DAY',
          },
        },
      }
    })
    .filter(Boolean)
    .slice(0, 4)
}

// Matches the published Happy Return / Refund policy pages.
const buildReturnPolicy = (origin) => ({
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'BD',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: 7,
  returnMethod: 'https://schema.org/ReturnByMail',
  returnFees: 'https://schema.org/ReturnShippingFees',
  merchantReturnLink: absoluteUrl('/page/happy-return', origin),
})

const safeSegments = (pathname) =>
  String(pathname || '/')
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })

const readSavedPages = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(PAGES_STORAGE_KEY) || 'null')
    if (Array.isArray(parsed)) {
      return parsed.reduce((acc, page) => {
        if (page?.slug) acc[page.slug] = page
        return acc
      }, {})
    }
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

const getDefaultImage = (origin, settings) => {
  const logo = String(settings?.siteLogo || '').trim()
  if (logo && !isDemoAsset(logo)) {
    const abs = imageUrl(logo, origin)
    if (abs) return abs
  }
  const slides = settings?.siteContent?.heroSlides || []
  for (const slide of slides) {
    const src = String(slide?.image || '').trim()
    if (!src || isDemoAsset(src)) continue
    const abs = imageUrl(src, origin)
    if (abs) return abs
  }
  return `${origin}${DEFAULT_OG_IMAGE_PATH}`
}

const socialUrl = (value) => {
  const raw = String(value || '').trim()
  if (!raw || !isRealSocialUrl(raw)) return ''
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

const setMeta = (attribute, key, content) => {
  let el = document.head.querySelector(`meta[${attribute}="${key}"]`)
  if (!content) {
    if (el) el.remove()
    return
  }
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attribute, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

const setCanonical = (href) => {
  let el = document.head.querySelector('link[rel="canonical"]')
  if (!href) {
    if (el) el.remove()
    return
  }
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

const writeJsonLd = (items) => {
  let script = document.getElementById('seo-jsonld')
  const list = (Array.isArray(items) ? items : [items]).filter(Boolean)
  if (list.length === 0) {
    if (script) script.remove()
    return
  }
  if (!script) {
    script = document.createElement('script')
    script.id = 'seo-jsonld'
    script.type = 'application/ld+json'
    document.head.appendChild(script)
  }
  script.textContent = JSON.stringify(list.length === 1 ? list[0] : list)
}

const buildBreadcrumbs = (items, origin) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.filter((item) => item?.name).map((item, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: item.name,
    item: absoluteUrl(item.path, origin),
  })),
})

const buildItemList = (items, origin) => ({
  '@type': 'ItemList',
  numberOfItems: items.length,
  itemListElement: items.slice(0, 24).map((product, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    url: absoluteUrl(productPath(product), origin),
    name:
      product.name ||
      product.name_bn ||
      (product.slug ? titleFromSlug(product.slug) : `Product ${index + 1}`),
  })),
})

const buildCollectionSchema = ({
  origin,
  siteName,
  lang,
  name,
  description,
  path,
  items = [],
}) => ({
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name,
  description,
  url: absoluteUrl(path, origin),
  inLanguage: lang === 'bn' ? 'bn-BD' : 'en',
  isPartOf: { '@type': 'WebSite', name: siteName, url: `${origin}/` },
  ...(items.length > 0 ? { mainEntity: buildItemList(items, origin) } : {}),
})

const pageDescription = (page, lang) => {
  const subtitle = stripHtml(pickText(lang, page?.subtitle, page?.subtitle_bn))
  if (subtitle) return subtitle
  const first = Array.isArray(page?.sections) ? page.sections[0] : null
  const body = stripHtml(pickText(lang, first?.body, first?.body_bn))
  return body
}

const resolvePage = (slug, library) => {
  const cleaned = String(slug || '').replace(/^\/?page\//, '').replace(/\/$/, '')
  const saved = readSavedPages()
  const savedEntry = saved?.[slug] || saved?.[cleaned]
  if (savedEntry?.hidden) return null
  const fallback = library?.getPage
    ? library.getPage(cleaned) || library.getPage(slug)
    : library?.pages?.[cleaned] ?? library?.pages?.[slug] ?? null
  return savedEntry || fallback || null
}

const SeoManager = () => {
  const location = useLocation()
  const { products } = useProducts()
  const { reviews } = useReview()
  const { settings } = useSettings()
  const { lang } = useLanguage()
  const [pageLibrary, setPageLibrary] = useState(null)
  // Categories, brands and pages are read from localStorage; re-run the tags
  // when the cloud sync or an admin save replaces them.
  const [syncTick, setSyncTick] = useState(0)

  // Only content-page routes need the bundled page library, so fetch it the
  // first time one is opened instead of shipping it in the main bundle.
  useEffect(() => {
    if (safeSegments(location.pathname)[0] !== 'page' || pageLibrary) return undefined
    let alive = true
    loadDefaultPages()
      .then((library) => {
        if (alive) setPageLibrary(library)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [location.pathname, pageLibrary])

  useEffect(() => {
    const refresh = () => setSyncTick((tick) => tick + 1)
    window.addEventListener('gb:remote', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('gb:remote', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  useEffect(() => {
    const origin = window.location.origin || 'https://kinile.com'
    const pathname = location.pathname || '/'
    const params = new URLSearchParams(location.search || '')
    const segments = safeSegments(pathname)
    const first = segments[0] || ''
    const siteName = String(settings.siteName || '').trim() || 'Kinile.com'
    const siteDescription =
      String(settings.siteDescription || '').trim() ||
      `Shop kitchen and home appliances, electronics, lifestyle products and showpieces online in Bangladesh with fast home delivery from ${siteName}.`
    const homeTitle = `${siteName} — Online Shopping in Bangladesh`
    const defaultImage = getDefaultImage(origin, settings)
    const categories = getMergedCategories({ includeEmpty: true })
    const brands = getMergedBrands()
    const homeLabel = pickText(lang, 'Home', 'হোম')
    const shopLabel = pickText(lang, 'Shop', 'শপ')

    // Admin keeps its own dynamic title and always stays out of search.
    if (first === 'admin') {
      setMeta('name', 'robots', PRIVATE_ROBOTS)
      setCanonical('')
      writeJsonLd([])
      return
    }

    let title = homeTitle
    let description = siteDescription
    let canonicalPath = normalizePath(pathname)
    let robots = PUBLIC_ROBOTS
    let ogType = 'website'
    let image = defaultImage
    let imageAlt = siteName
    let structured = []

    const setTitle = (pageTitle) => {
      title = `${pageTitle} | ${siteName}`
    }

    const listPath = (path) => absoluteUrl(path, origin)

    if (!first) {
      canonicalPath = '/'
      const contactPoint = buildContactPoint(settings)
      const organization = {
        '@context': 'https://schema.org',
        '@type': 'OnlineStore',
        '@id': `${origin}/#organization`,
        name: siteName,
        url: `${origin}/`,
        description: siteDescription,
        currenciesAccepted: 'BDT',
        ...(settings.sitePhone || settings.callOrderNumber
          ? { telephone: String(settings.callOrderNumber || settings.sitePhone) }
          : {}),
        ...(settings.siteEmail ? { email: String(settings.siteEmail) } : {}),
        ...(contactPoint ? { contactPoint: [contactPoint] } : {}),
        ...(settings.siteAddress
          ? {
              address: {
                '@type': 'PostalAddress',
                streetAddress: String(settings.siteAddress),
                addressCountry: 'BD',
              },
            }
          : {}),
        ...(settings.siteLogo && !isDemoAsset(settings.siteLogo)
          ? { logo: imageUrl(settings.siteLogo, origin) }
          : {}),
        ...(() => {
          const sameAs = [settings.facebook, settings.instagram, settings.youtube, settings.tiktok]
            .map(socialUrl)
            .filter(Boolean)
          return sameAs.length ? { sameAs } : {}
        })(),
      }
      const website = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        name: siteName,
        url: `${origin}/`,
        description: siteDescription,
        inLanguage: lang === 'bn' ? 'bn-BD' : 'en',
        publisher: { '@id': `${origin}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${origin}/search?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      }
      structured = [website, organization]
    } else if (first === 'shop') {
      setTitle('Shop All Products')
      canonicalPath = '/shop'
      description = truncateText(`Shop all products online at ${siteName}. ${siteDescription}`)
      structured = [
        buildCollectionSchema({
          origin,
          siteName,
          lang,
          name: 'Shop All Products',
          description,
          path: '/shop',
          items: products,
        }),
        buildBreadcrumbs([{ name: homeLabel, path: '/' }, { name: 'Shop', path: '/shop' }], origin),
      ]
    } else if (first === 'collections') {
      const categorySlug = segments[1] || ''
      const subSlug = segments[2] || ''
      const category = categories.find((cat) => cat.slug === categorySlug)
      const subcategory = subSlug
        ? (category?.children || []).find((child) => child.slug === subSlug)
        : null
      const categoryName =
        pickText(lang, category?.name, category?.name_bn) || titleFromSlug(categorySlug)
      const subcategoryName = subcategory
        ? pickText(lang, subcategory.name, subcategory.name_bn) || titleFromSlug(subSlug)
        : ''
      const pageName = subcategoryName ? `${categoryName} - ${subcategoryName}` : categoryName
      setTitle(pageName || 'Collections')
      const categoryDescription = category
        ? stripHtml(pickText(lang, category.description, category.description_bn))
        : ''
      description = truncateText(
        categoryDescription || `Shop ${pageName || 'products'} online at ${siteName}. ${siteDescription}`
      )
      const categoryImage = imageUrl(category?.image, origin)
      if (categoryImage) {
        image = categoryImage
        imageAlt = pageName
      }
      const items = products.filter(
        (product) =>
          (!categorySlug || product.category === categorySlug) &&
          (!subSlug || product.subcategory === subSlug)
      )
      const crumbItems = [{ name: homeLabel, path: '/' }, { name: shopLabel, path: '/shop' }]
      if (categorySlug) {
        crumbItems.push({
          name: categoryName,
          path: `/collections/${encodeURIComponent(categorySlug)}`,
        })
      }
      if (subSlug) {
        crumbItems.push({
          name: subcategoryName || titleFromSlug(subSlug),
          path: `/collections/${encodeURIComponent(categorySlug)}/${encodeURIComponent(subSlug)}`,
        })
      }
      structured = [
        buildCollectionSchema({
          origin,
          siteName,
          lang,
          name: pageName || 'Collections',
          description,
          path: canonicalPath,
          items,
        }),
        buildBreadcrumbs(crumbItems, origin),
      ]
    } else if (first === 'offer-zone') {
      setTitle('Offer Zone')
      canonicalPath = '/offer-zone'
      description = truncateText(
        `Shop current offers and discounts online at ${siteName}. ${siteDescription}`
      )
      const items = products.filter(
        (product) => Number(product.oldPrice) > Number(product.price)
      )
      structured = [
        buildCollectionSchema({
          origin,
          siteName,
          lang,
          name: 'Offer Zone',
          description,
          path: '/offer-zone',
          items,
        }),
        buildBreadcrumbs([{ name: homeLabel, path: '/' }, { name: 'Offer Zone', path: '/offer-zone' }], origin),
      ]
    } else if (first === 'products' || first === 'product') {
      const key = segments[1] || ''
      const product =
        products.find((item) => String(item.slug) === key) ||
        products.find((item) => String(item.id) === key)
      if (product) {
        const name = pickText(lang, product.name, product.name_bn) || 'Product'
        title = `${name} | ${siteName}`
        canonicalPath = normalizePath(productPath(product))
        const rawDescription = pickText(
          lang,
          product.short || product.description,
          product.short_bn || product.description_bn
        )
        description = truncateText(
          stripHtml(rawDescription) ||
            `${name} available online at ${siteName}. ${siteDescription}`
        )
        const productImages = []
        const candidates = [product.image, ...(Array.isArray(product.gallery) ? product.gallery : [])]
        for (const candidate of candidates) {
          const abs = imageUrl(candidate, origin)
          if (abs && !productImages.includes(abs)) productImages.push(abs)
        }
        if (productImages[0]) {
          image = productImages[0]
          imageAlt = name
        }
        ogType = 'product'

        const category = categories.find((cat) => cat.slug === product.category)
        const categoryName = category
          ? pickText(lang, category.name, category.name_bn) || titleFromSlug(category.slug)
          : titleFromSlug(product.category || '')
        const productUrl = listPath(canonicalPath)
        const productReviews = (Array.isArray(reviews) ? reviews : []).filter(
          (review) => String(review.productId) === String(product.id)
        )
        const validRatings = productReviews
          .map((review) => Number(review.rating))
          .filter((rating) => Number.isFinite(rating) && rating > 0)
        const averageRating = validRatings.length
          ? validRatings.reduce((sum, rating) => sum + rating, 0) / validRatings.length
          : Number(product.rating) > 0
            ? Number(product.rating)
            : 0
        const ratingCount =
          validRatings.length ||
          (averageRating > 0 ? Math.max(0, Number(product.reviewCount) || 0) : 0)
        const schemaReviews = productReviews
          .filter((review) => Number(review.rating) > 0)
          .slice(0, 5)
          .map((review) => {
            const reviewBody = stripHtml(review.comment || '').slice(0, 1000)
            const created = review.createdAt ? new Date(review.createdAt) : null
            const datePublished =
              created && !Number.isNaN(created.getTime()) ? created.toISOString() : ''
            return {
              '@type': 'Review',
              reviewRating: {
                '@type': 'Rating',
                ratingValue: Math.max(1, Math.min(5, Number(review.rating))),
                bestRating: '5',
                worstRating: '1',
              },
              author: {
                '@type': 'Person',
                name: String(review.userName || 'Customer').slice(0, 80),
              },
              ...(reviewBody ? { reviewBody } : {}),
              ...(datePublished ? { datePublished } : {}),
            }
          })
        const shippingDetails = buildShippingDetails(settings)
        const schemaDescription = stripHtml(
          pickText(lang, product.description, product.description_bn) ||
            rawDescription ||
            description
        ).slice(0, 5000)
        const sku = String(
          product.sku || product.supplierSku || product.id || product.slug || ''
        )
        const productSchema = {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name,
          url: productUrl,
          ...(schemaDescription ? { description: schemaDescription } : {}),
          image: productImages.length ? productImages.slice(0, 8) : [defaultImage],
          ...(sku ? { sku } : {}),
          ...(product.brand
            ? { brand: { '@type': 'Brand', name: String(product.brand) } }
            : {}),
          ...(categoryName ? { category: categoryName } : {}),
          offers: {
            '@type': 'Offer',
            url: productUrl,
            price: String(Number(product.price) || 0),
            priceCurrency: 'BDT',
            availability:
              product.stock == null || Number(product.stock) > 0
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            itemCondition: 'https://schema.org/NewCondition',
            seller: { '@type': 'OnlineStore', name: siteName },
            ...(shippingDetails.length > 0 ? { shippingDetails } : {}),
            hasMerchantReturnPolicy: buildReturnPolicy(origin),
          },
          ...(schemaReviews.length > 0 ? { review: schemaReviews } : {}),
          ...(averageRating > 0 && ratingCount > 0
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: averageRating.toFixed(1),
                  reviewCount: ratingCount,
                  bestRating: '5',
                  worstRating: '1',
                },
              }
            : {}),
        }
        const crumbs = [
          { name: homeLabel, path: '/' },
          { name: shopLabel, path: '/shop' },
        ]
        if (category) {
          crumbs.push({
            name: categoryName,
            path: `/collections/${encodeURIComponent(category.slug)}`,
          })
        }
        crumbs.push({ name, path: canonicalPath })
        structured = [productSchema, buildBreadcrumbs(crumbs, origin)]
      } else {
        setTitle('Product')
        if (products.length > 0) robots = NAV_ROBOTS
      }
    } else if (first === 'search') {
      const query = params.get('q') || ''
      title = query ? `Search: ${query} | ${siteName}` : `Search | ${siteName}`
      description = `Search products at ${siteName}.`
      robots = NAV_ROBOTS
      canonicalPath = '/search'
    } else if (first === 'brands') {
      setTitle('Brands')
      canonicalPath = '/brands'
      description = truncateText(`Browse all brands available at ${siteName}. ${siteDescription}`)
      const brandItems = brands.filter((brand) => brand?.slug)
      structured = [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: pickText(lang, 'Brands', 'ব্র্যান্ড'),
          description,
          url: listPath('/brands'),
          inLanguage: lang === 'bn' ? 'bn-BD' : 'en',
          isPartOf: { '@type': 'WebSite', name: siteName, url: `${origin}/` },
          ...(brandItems.length
            ? {
                mainEntity: {
                  '@type': 'ItemList',
                  numberOfItems: brandItems.length,
                  itemListElement: brandItems.map((brand, index) => ({
                    '@type': 'ListItem',
                    position: index + 1,
                    name: pickText(lang, brand.name, brand.name_bn) || titleFromSlug(brand.slug),
                    url: listPath(`/brand/${encodeURIComponent(brand.slug)}`),
                  })),
                },
              }
            : {}),
        },
        buildBreadcrumbs([{ name: homeLabel, path: '/' }, { name: pickText(lang, 'Brands', 'ব্র্যান্ড'), path: '/brands' }], origin),
      ]
    } else if (first === 'brand') {
      const slug = segments[1] || ''
      const brand = brands.find((item) => item.slug === slug)
      if (brand) {
        const name = pickText(lang, brand.name, brand.name_bn) || titleFromSlug(slug)
        setTitle(name)
        imageAlt = name
        canonicalPath = normalizePath(pathname)
        const brandDescription = stripHtml(
          pickText(lang, brand.description, brand.description_bn)
        )
        description = truncateText(
          brandDescription || `Shop ${name} products online at ${siteName}. ${siteDescription}`
        )
        const logo = imageUrl(brand.logo, origin)
        if (logo) image = logo
        const items = products.filter(
          (product) =>
            String(product.brand || '').toLowerCase() === String(brand.name || '').toLowerCase()
        )
        const brandUrl = listPath(canonicalPath)
        const brandSchema = {
          '@context': 'https://schema.org',
          '@type': 'Brand',
          '@id': `${brandUrl}#brand`,
          name,
          url: brandUrl,
          ...(brandDescription ? { description: brandDescription } : {}),
          ...(logo ? { logo } : {}),
        }
        structured = [
          brandSchema,
          {
            ...buildCollectionSchema({
              origin,
              siteName,
              lang,
              name,
              description,
              path: canonicalPath,
              items,
            }),
            about: { '@id': brandSchema['@id'] },
          },
          buildBreadcrumbs(
            [
              { name: homeLabel, path: '/' },
              { name: pickText(lang, 'Brands', 'ব্র্যান্ড'), path: '/brands' },
              { name, path: canonicalPath },
            ],
            origin
          ),
        ]
      } else {
        setTitle('Brand')
        if (brands.length > 0) robots = NAV_ROBOTS
      }
    } else if (first === 'page') {
      const slug = segments[1] || ''
      const page = resolvePage(slug, pageLibrary)
      if (page) {
        const pageTitle =
          pickText(lang, page.title, page.title_bn) || titleFromSlug(slug)
        setTitle(pageTitle)
        canonicalPath = normalizePath(`/page/${encodeURIComponent(slug)}`)
        description = truncateText(
          pageDescription(page, lang) || `${pageTitle} | ${siteName}`
        )
        const pageUrl = listPath(canonicalPath)
        const pageSchema = {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: pageTitle,
          description,
          url: pageUrl,
          inLanguage: lang === 'bn' ? 'bn-BD' : 'en',
          isPartOf: { '@type': 'WebSite', name: siteName, url: `${origin}/` },
        }
        const pageKey = String(slug || '').replace(/^\/?page\//, '').replace(/\/$/, '')
        if (pageKey === 'faq') {
          const questions = (Array.isArray(page.sections) ? page.sections : [])
            .map((section) => {
              const question = stripHtml(
                fillPageTokens(pickText(lang, section.heading, section.heading_bn), settings)
              )
              const answer = collectPageText(
                [
                  ...pickLines(lang, section.body, section.body_bn),
                  ...pickLines(lang, section.bullets, section.bullets_bn),
                ],
                settings
              )
              return question && answer
                ? {
                    '@type': 'Question',
                    name: question,
                    acceptedAnswer: { '@type': 'Answer', text: answer },
                  }
                : null
            })
            .filter(Boolean)
          if (questions.length > 0) {
            pageSchema['@type'] = 'FAQPage'
            pageSchema.mainEntity = questions
          }
        } else if (pageKey === 'contact-us') {
          pageSchema['@type'] = 'ContactPage'
          const contactPoint = buildContactPoint(settings)
          if (contactPoint) pageSchema.mainEntity = contactPoint
        } else if (pageKey === 'about-us') {
          pageSchema['@type'] = 'AboutPage'
          pageSchema.about = { '@type': 'OnlineStore', name: siteName, url: `${origin}/` }
        }
        structured = [
          pageSchema,
          buildBreadcrumbs(
            [
              { name: homeLabel, path: '/' },
              { name: pageTitle, path: canonicalPath },
            ],
            origin
          ),
        ]
      } else {
        setTitle('Page')
        robots = NAV_ROBOTS
        canonicalPath = normalizePath(pathname)
      }
    } else if (first === 'cart') {
      setTitle('Cart')
      robots = PRIVATE_ROBOTS
    } else if (first === 'checkout') {
      setTitle('Checkout')
      robots = PRIVATE_ROBOTS
    } else if (first === 'order-success') {
      setTitle('Order Confirmation')
      robots = PRIVATE_ROBOTS
    } else if (first === 'track' || first === 'order-tracking') {
      setTitle('Track Order')
      robots = PRIVATE_ROBOTS
    } else if (first === 'login') {
      setTitle('Sign In')
      robots = PRIVATE_ROBOTS
    } else if (first === 'register') {
      setTitle('Create Account')
      robots = PRIVATE_ROBOTS
    } else if (first === 'forgot-password') {
      setTitle('Forgot Password')
      robots = PRIVATE_ROBOTS
    } else if (first === 'account') {
      setTitle('My Account')
      robots = PRIVATE_ROBOTS
    } else if (first === 'my') {
      setTitle(
        segments[1] === 'wishlists'
          ? 'Wishlist'
          : segments[1] === 'orders'
            ? 'My Orders'
            : 'My Account'
      )
      robots = PRIVATE_ROBOTS
    } else if (first === 'my-orders') {
      setTitle('My Orders')
      robots = PRIVATE_ROBOTS
    } else if (first === 'wishlist') {
      setTitle('Wishlist')
      robots = PRIVATE_ROBOTS
    } else {
      // Unknown path: the router renders NotFound, so don't index it.
      title = `Page Not Found | ${siteName}`
      robots = NAV_ROBOTS
    }

    const canonicalUrl = absoluteUrl(canonicalPath, origin)
    description = truncateText(description, 280)

    document.title = title
    setMeta('name', 'description', description)
    setMeta('name', 'robots', robots)
    setMeta('property', 'og:type', ogType)
    setMeta('property', 'og:site_name', siteName)
    setMeta('property', 'og:title', title)
    setMeta('property', 'og:description', description)
    setMeta('property', 'og:url', canonicalUrl)
    setMeta('property', 'og:image', image)
    setMeta('property', 'og:image:alt', imageAlt || title)
    setMeta('property', 'og:locale', lang === 'bn' ? 'bn_BD' : 'en_US')
    setMeta('name', 'twitter:card', 'summary_large_image')
    setMeta('name', 'twitter:title', title)
    setMeta('name', 'twitter:description', description)
    setMeta('name', 'twitter:image', image)
    setCanonical(canonicalUrl)
    writeJsonLd(structured)
    // syncTick is intentionally part of the dependencies so a cloud refresh
    // re-reads the saved categories, brands and pages.
  }, [location.pathname, location.search, settings, products, reviews, lang, syncTick, pageLibrary])

  return null
}

export default SeoManager
