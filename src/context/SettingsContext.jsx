import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { stageStore, commitStaged, clearStaged } from '../services/store'
import { isDemoAsset, isRealSocialUrl } from '../utils/media'
import { defaultFlashSale } from '../utils/flashSale'

const SettingsContext = createContext()

const STORAGE_KEY = 'gb_settings'

import { heroSlides as defaultHeroSlides, sideBanners as defaultSideBanners, promoBanners as defaultPromoBanners } from '../data/catalog'

export const defaultHomeLayout = [
  { id: 'hero', type: 'hero', enabled: true, order: 0 },
  { id: 'trust', type: 'trust', enabled: true, order: 1 },
  { id: 'categories', type: 'categories', enabled: true, order: 2, title: 'Featured Categories', titleBn: 'ফিচার্ড ক্যাটাগরি', subtitle: 'Shop by your favorite category', subtitleBn: 'আপনার পছন্দের ক্যাটাগরি অনুযায়ী কিনুন', href: '/shop', linkLabel: 'View All Categories', linkLabelBn: 'সব ক্যাটাগরি দেখুন' },
  { id: 'flash', type: 'flash', enabled: true, order: 3 },
  { id: 'top', type: 'productRow', enabled: true, order: 4, title: 'Top Selling Products', subtitle: 'Most popular items this week', titleBn: 'সর্বাধিক বিক্রিত পণ্য', subtitleBn: 'এই সপ্তাহের সবচেয়ে জনপ্রিয় পণ্য', href: '/shop?sort=best', linkLabel: 'View All', linkLabelBn: 'সব দেখুন', filter: 'topSelling', limit: 4 },
  { id: 'brands', type: 'brands', enabled: true, order: 5 },
  { id: 'row_new', type: 'productRow', enabled: true, order: 6, title: 'New Arrivals', titleBn: 'নতুন সংগ্রহ', subtitle: 'Fresh picks added to the collection', subtitleBn: 'সংগ্রহে নতুন যোগ হওয়া পণ্য', href: '/shop', linkLabel: 'View All', linkLabelBn: 'সব দেখুন', filter: 'featured', limit: 5 },
  { id: 'promo', type: 'promo', enabled: true, order: 11 },
  { id: 'testimonials', type: 'testimonials', enabled: true, order: 12 },
  { id: 'cta', type: 'cta', enabled: true, order: 13 },
]

// The owner-approved home artwork (three hero slides + the two side banners).
// The admin row was accidentally saved with only one temporary slide and no
// side banners, so we restore this exact layout when that state is detected.
// Saving Site Content once from the admin panel writes it back to the cloud;
// any later hero/banner change prevents this fallback from applying.
const MEDIA = 'https://agfvtgzmhzuxuaetfinv.supabase.co/storage/v1/object/public/media'
const approvedHeroSlides = [
  { id: 2, image: `${MEDIA}/settings/1794625057754-nfj5kq.webp`, href: '/collections/dates', alt: '' },
  { id: 1794300791003.5989, image: `${MEDIA}/settings/1794625057992-87flz5.webp`, href: '', alt: '' },
  { id: 1794628562152.716, image: `${MEDIA}/uploads/1796127404728-c5njp3.webp`, href: '', alt: '' },
]
const approvedSideBanners = [
  { id: 1, image: `${MEDIA}/uploads/1794636362470-ji040x.webp`, href: '/shop', alt: 'Shop all products' },
  { id: 2, image: `${MEDIA}/settings/1794625058691-52jh12.webp`, href: '/shop', alt: 'Special offer' },
]
const BROKEN_STATE_SLIDES = ['1794625057992-87flz5.webp', '1796437521580-uwjg7p.webp']

// Sections that only existed in the bundled grocery demo. They are removed on
// load so neither the storefront nor the admin list can show them again; the
// next admin save also drops them from the cloud row.
const LEGACY_HOME_SECTION_IDS = ['row_honey', 'row_dates', 'row_cooking', 'row_organic', 'row_grocery']

export const stripLegacyHomeSections = (layout) => {
  if (!Array.isArray(layout)) return layout
  return layout.filter((item) => !LEGACY_HOME_SECTION_IDS.includes(item?.id))
}

const defaultSettings = {
  // Site info
  siteName: 'Kinile.com',
  siteTagline: 'Your Ultimate Choice for Life',
  siteTagline_bn: 'জীবনের প্রতিটি প্রয়োজনে আপনার পছন্দের ঠিকানা',
  siteDescription:
    'Shop kitchen and home appliances, televisions, air conditioners, refrigerators, fans, rice cookers, lifestyle products and showpieces online in Bangladesh. Fast home delivery and cash on delivery available.',
  siteLogo: '',
  siteEmail: '',
  sitePhone: '+8801708429595',
  siteAddress: 'Dhaka, Bangladesh',
  whatsappNumber: '+8801708429595',
  callOrderNumber: '+8801708429595',
  facebook: '',
  instagram: '',
  youtube: '',
  // Leave empty to show the free-delivery line generated from the setting below.
  topBarText: '',
  topBarText_bn: '',
  
  // Home Layout
  homeLayout: defaultHomeLayout,

  // Page top banners (shown on Shop/Category, Offer Zone and Brands pages)
  pageBanners: {
    shop: '',
    offer: '',
    brands: '',
  },
  
  // Site Content
  siteContent: {
    heroSlides: defaultHeroSlides,
    sideBanners: defaultSideBanners,
    promoBanners: defaultPromoBanners,
    footerAbout:
      'Your trusted online superstore in Bangladesh — kitchen and home appliances, televisions, air conditioners, refrigerators, lifestyle products and showpieces, delivered to your door.',
    footerAbout_bn:
      'বাংলাদেশের বিশ্বস্ত অনলাইন সুপারস্টোর — কিচেন ও হোম অ্যাপ্লায়েন্স, টিভি, এসি, রেফ্রিজারেটর, ফ্যান, রাইস কুকার, লাইফস্টাইল পণ্য ও শোপিস, সব এক জায়গায়; দরজায় ডেলিভারি।',
    footerCopyright: `© ${new Date().getFullYear()} Kinile.com. All rights reserved.`,
    footerCopyrightBn: `© ${new Date().getFullYear()} Kinile.com। সর্বস্বত্ব সংরক্ষিত।`,
    homeSectionTitle: 'Our Products',
    newsletterText: 'Subscribe to get updates on offers and new products',
    newsletterTextBn: 'নতুন অফার ও পণ্যের খবর পেতে সাবস্ক্রাইব করুন',
    ctaTitle: 'Everything for your home, in one place',
    ctaTitleBn: 'ঘরের প্রয়োজনীয় সবকিছু, এক জায়গায়',
    ctaSubtitle: 'Free delivery on orders of ৳2,000 or more · Cash on delivery available',
    ctaSubtitleBn: '৳২,০০০ টাকা বা তার বেশি অর্ডারে ফ্রি ডেলিভারি · ক্যাশ অন ডেলিভারি আছে',
    ctaButton: 'Shop Now',
    ctaButtonBn: 'এখনই কিনুন',
    ctaHref: '/shop',
    // Product page "Why buy from us" card. Editable from Admin → Site Content.
    whyBuyTitle: 'Why buy from us',
    whyBuyTitleBn: 'কেন আমাদের কাছ থেকে কিনবেন',
    whyBuyPoints: [
      { en: 'Direct sourcing, no middlemen', bn: 'সরাসরি সোর্সিং, কোনো মধ্যস্বত্বভোগী নেই' },
      { en: 'Checked before every dispatch', bn: 'প্রতিবার পাঠানোর আগে যাচাই' },
      { en: 'Secure packaging, sealed products', bn: 'নিরাপদ প্যাকেজিং, সিলড পণ্য' },
      { en: '7-day happy return policy', bn: '৭ দিনের হ্যাপি রিটার্ন নীতি' },
    ],
  },
  
  // Delivery
  deliveryCharges: [
    { id: 1, area: 'Inside Dhaka', charge: 60 },
    { id: 2, area: 'Outside Dhaka', charge: 120 },
  ],
  // Orders at or above this amount ship free. 0 disables the offer.
  freeDeliveryThreshold: 2000,
  deliverySlots: [
    { id: 1, label: 'সকাল ১০টা - ১২টা', enabled: true },
    { id: 2, label: 'দুপুর ১২টা - ২টা', enabled: true },
    { id: 3, label: 'বিকেল ৪টা - ৬টা', enabled: true },
    { id: 4, label: 'সন্ধ্যা ৬টা - ৮টা', enabled: true },
  ],
  
  // Payment
  paymentMethods: {
    cod: { enabled: true, name: 'Cash on Delivery', name_bn: 'ক্যাশ অন ডেলিভারি' },
    bkash: {
      enabled: true,
      name: 'bKash',
      name_bn: 'বিকাশ',
      number: '01321208940',
      instructions: 'Send money to this bKash number, then enter your sender number and transaction ID below.',
      instructions_bn: 'এই বিকাশ নম্বরে টাকা পাঠিয়ে নিচে আপনার পাঠানো নম্বর ও ট্রানজেকশন আইডি দিন।',
    },
    nagad: {
      enabled: true,
      name: 'Nagad',
      name_bn: 'নগদ',
      number: '01321208940',
      instructions: 'Send money to this Nagad number, then enter your sender number and transaction ID below.',
      instructions_bn: 'এই নগদ নম্বরে টাকা পাঠিয়ে নিচে আপনার পাঠানো নম্বর ও ট্রানজেকশন আইডি দিন।',
    },
    rocket: { enabled: true, name: 'Rocket', name_bn: 'রকেট', number: '', instructions: '', instructions_bn: '' },
    card: { enabled: false, name: 'Debit/Credit Card', name_bn: 'ডেবিট/ক্রেডিট কার্ড' },
  },
  
  // Coupons
  coupons: [],
  
  // Marketing
  notifications: [],

  // Timed flash sale shown on the home page.
  flashSale: { ...defaultFlashSale },
  
  // Expenses
  expenses: [],

  // Owner investments / capital put into the business (kept separate from sales)
  investments: [],
  
  // Staff/roles
  staff: [],
}

export const useSettings = () => {
  const context = useContext(SettingsContext)
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider')
  }
  return context
}

// Copy saved when the store was still gift-only. Exact matches are upgraded to
// the all-category wording; anything the admin wrote themselves is left alone.
const LEGACY_COPY = {
  footerAbout:
    'Gift Shop is your trusted online gift & showpiece store in Bangladesh. We deliver carefully selected gifts, showpieces and home décor to your doorstep.',
  footerAbout_bn:
    'গিফট শপ বাংলাদেশের বিশ্বস্ত অনলাইন গিফট ও শোপিস স্টোর। আমরা যত্নে বাছাই করা উপহার, শোপিস ও হোম ডেকোর আপনার দরজায় পৌঁছে দিই।',
  tagline_bn: 'নিখুঁত উপহার ও আকর্ষণীয় শোপিসের জন্য আপনার সেরা পছন্দ',
  siteDescription:
    'Discover great deals on Kinilen.com! Shop quality products at affordable prices with a convenient online shopping experience, trusted service, and exciting offers across multiple categories.',
}

const mergeSavedSettings = (parsed) => {
  const merged = JSON.parse(JSON.stringify({ ...defaultSettings, ...parsed }))
  merged.siteContent = JSON.parse(JSON.stringify({ ...defaultSettings.siteContent, ...(parsed.siteContent || {}) }))
  merged.paymentMethods = { ...defaultSettings.paymentMethods, ...(parsed.paymentMethods || {}) }
  merged.pageBanners = { ...defaultSettings.pageBanners, ...(parsed.pageBanners || {}) }
  if (!Array.isArray(merged.expenses)) merged.expenses = []
  if (!Array.isArray(merged.investments)) merged.investments = []
  merged.flashSale = { ...defaultSettings.flashSale, ...(parsed.flashSale || {}) }
  if (!Array.isArray(merged.flashSale.productIds)) merged.flashSale.productIds = []
  // Leftover demo contact data from the bundled template must never surface on
  // a store that has its own identity.
  if (typeof merged.siteEmail === 'string' && /@ghorerbazar\.(com|demo)$/i.test(merged.siteEmail.trim())) {
    merged.siteEmail = ''
  }
  // Placeholder social links (https://facebook.com/ and friends) look live but
  // dump visitors on the network home page, so treat them as unset.
  ;['facebook', 'instagram', 'youtube'].forEach((key) => {
    if (!isRealSocialUrl(merged[key])) merged[key] = ''
  })
  // Earlier versions saved a half-baked copyright such as
  // "c 2026 . All rights Giftshop.com" and grocery copy in the footer.
  if (
    typeof merged.siteContent.footerCopyright === 'string' &&
    /^\s*[©c]\s*\d{4}\s*\./i.test(merged.siteContent.footerCopyright)
  ) {
    merged.siteContent.footerCopyright = `© ${new Date().getFullYear()} ${merged.siteName}. All rights reserved.`
  }
  if (
    typeof merged.siteContent.footerAbout === 'string' &&
    (/grocery/i.test(merged.siteContent.footerAbout) ||
      /ghorer\s?bazar/i.test(merged.siteContent.footerAbout))
  ) {
    merged.siteContent.footerAbout = defaultSettings.siteContent.footerAbout
  }
  // Upgrade leftover gift-only copy to the all-category wording.
  if (merged.siteContent.footerAbout === LEGACY_COPY.footerAbout) {
    merged.siteContent.footerAbout = defaultSettings.siteContent.footerAbout
  }
  if (merged.siteContent.footerAbout_bn === LEGACY_COPY.footerAbout_bn) {
    merged.siteContent.footerAbout_bn = defaultSettings.siteContent.footerAbout_bn
  }
  if (merged.siteTagline_bn === LEGACY_COPY.tagline_bn) {
    merged.siteTagline_bn = defaultSettings.siteTagline_bn
  }
  if (merged.siteDescription === LEGACY_COPY.siteDescription) {
    merged.siteDescription = defaultSettings.siteDescription
  }
  Object.keys(defaultSettings.paymentMethods).forEach((key) => {
    merged.paymentMethods[key] = {
      ...defaultSettings.paymentMethods[key],
      ...(parsed.paymentMethods?.[key] || {}),
    }
    if (!merged.paymentMethods[key].number) {
      merged.paymentMethods[key].number = defaultSettings.paymentMethods[key].number || ''
    }
  })
  // An explicitly saved (possibly empty) list wins, so deleting the last slide
  // or banner stays deleted instead of the bundled demo content coming back.
  if (Array.isArray(parsed.siteContent?.heroSlides)) {
    merged.siteContent.heroSlides = parsed.siteContent.heroSlides
  } else {
    merged.siteContent.heroSlides = JSON.parse(JSON.stringify(defaultSettings.siteContent.heroSlides))
  }
  if (Array.isArray(parsed.siteContent?.sideBanners)) {
    merged.siteContent.sideBanners = parsed.siteContent.sideBanners
  } else {
    merged.siteContent.sideBanners = JSON.parse(JSON.stringify(defaultSettings.siteContent.sideBanners))
  }
  if (Array.isArray(parsed.siteContent?.promoBanners)) {
    merged.siteContent.promoBanners = parsed.siteContent.promoBanners
  } else {
    merged.siteContent.promoBanners = JSON.parse(JSON.stringify(defaultSettings.siteContent.promoBanners))
  }
  if (!Array.isArray(merged.homeLayout) || merged.homeLayout.length === 0) {
    merged.homeLayout = JSON.parse(JSON.stringify(defaultHomeLayout))
  } else {
    const cleaned = stripLegacyHomeSections(merged.homeLayout)
    merged.homeLayout = cleaned.length
      ? cleaned.map((item, idx) => ({ order: idx, enabled: true, ...item }))
      : JSON.parse(JSON.stringify(defaultHomeLayout))
  }
  // Older saved layouts predate the Bengali heading fields. Fill the blanks
  // from the built-in copy when the English text still matches the default, so
  // Bengali mode never falls back to English headings.
  merged.homeLayout = merged.homeLayout.map((item) => {
    const fallback = defaultHomeLayout.find((def) => def.id === item.id)
    if (!fallback) return item
    const next = { ...item }
    ;[
      ['title', 'titleBn'],
      ['subtitle', 'subtitleBn'],
      ['linkLabel', 'linkLabelBn'],
    ].forEach(([enKey, bnKey]) => {
      if (!next[bnKey] && fallback[bnKey] && (!next[enKey] || next[enKey] === fallback[enKey])) {
        next[bnKey] = fallback[bnKey]
      }
    })
    return next
  })
  // Same for footer copy saved before the bilingual fields existed.
  const savedContent = parsed.siteContent || {}
  if (
    !merged.siteContent.newsletterTextBn &&
    (!savedContent.newsletterText ||
      savedContent.newsletterText === defaultSettings.siteContent.newsletterText)
  ) {
    merged.siteContent.newsletterTextBn = defaultSettings.siteContent.newsletterTextBn
  }
  if (
    !merged.siteContent.footerCopyrightBn &&
    (!savedContent.footerCopyright ||
      savedContent.footerCopyright === defaultSettings.siteContent.footerCopyright)
  ) {
    merged.siteContent.footerCopyrightBn = defaultSettings.siteContent.footerCopyrightBn
  }
  // Drop artwork that is no longer safe to show (bundled demo art, retired
  // offer banners and the hero image with a deployment URL baked in).
  ;['heroSlides', 'sideBanners', 'promoBanners'].forEach((key) => {
    merged.siteContent[key] = (Array.isArray(merged.siteContent[key]) ? merged.siteContent[key] : []).filter(
      (item) => item && item.image && !isDemoAsset(item.image)
    )
  })
  // The bundled template also put its "20% OFF" promo photo into the Offer Zone
  // and Brands page banners. Blank those so the page shows its ink background
  // until the admin uploads real page artwork.
  Object.keys(merged.pageBanners).forEach((key) => {
    if (isDemoAsset(merged.pageBanners[key])) merged.pageBanners[key] = ''
  })
  // Restore the approved hero/side artwork from the accidentally-saved state
  // (one neutral slide + the temporary offer upload, no side banners).
  const heroImages = (merged.siteContent.heroSlides || []).map((slide) => String(slide?.image || ''))
  const isAccidentalHeroState =
    heroImages.length === BROKEN_STATE_SLIDES.length &&
    BROKEN_STATE_SLIDES.every((name) => heroImages.some((src) => src.includes(name))) &&
    (merged.siteContent.sideBanners || []).length === 0
  if (isAccidentalHeroState) {
    merged.siteContent.heroSlides = JSON.parse(JSON.stringify(approvedHeroSlides))
    merged.siteContent.sideBanners = JSON.parse(JSON.stringify(approvedSideBanners))
  }
  return merged
}

const titleCaseSlug = (slug) =>
  String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

// Every page gets its own <title>. Product names are read from the cached
// catalog so a shared link shows the item name instead of the shop slogan.
const titleForPath = (settings, pathname) => {
  const name = settings.siteName || 'Kinile.com'
  const base = `${name} — Online Shopping in Bangladesh`
  const path = pathname || '/'
  const productName = (slug) => {
    try {
      const list = JSON.parse(localStorage.getItem('gb_products') || '[]')
      const product = Array.isArray(list) ? list.find((p) => p.slug === slug) : null
      return product?.name || ''
    } catch {
      return ''
    }
  }

  if (path === '/' || path === '') return base
  if (path.startsWith('/products/')) {
    const slug = decodeURIComponent(path.split('/')[2] || '')
    const product = productName(slug)
    return product ? `${product} | ${name}` : `Product | ${name}`
  }
  if (path.startsWith('/collections/')) {
    return `${titleCaseSlug(path.split('/')[2])} | ${name}`
  }
  if (path.startsWith('/brand/')) return `${titleCaseSlug(path.split('/')[2])} | ${name}`
  if (path.startsWith('/page/')) return `${titleCaseSlug(path.split('/')[2])} | ${name}`
  if (path.startsWith('/order-success')) return `Order Confirmation | ${name}`
  if (path.startsWith('/track') || path.startsWith('/order-tracking')) return `Track Order | ${name}`
  if (path.startsWith('/account') || path.startsWith('/my')) return `My Account | ${name}`
  if (path.startsWith('/shop')) return `Shop All Products | ${name}`
  if (path.startsWith('/search')) return `Search | ${name}`
  if (path.startsWith('/offer-zone')) return `Offer Zone | ${name}`
  if (path.startsWith('/brands')) return `Brands | ${name}`
  if (path.startsWith('/cart')) return `Cart | ${name}`
  if (path.startsWith('/checkout')) return `Checkout | ${name}`
  if (path.startsWith('/login')) return `Sign In | ${name}`
  if (path.startsWith('/register')) return `Create Account | ${name}`
  if (path.startsWith('/forgot-password')) return `Forgot Password | ${name}`
  if (path.startsWith('/admin')) return `Admin | ${name}`
  return base
}

export const SettingsProvider = ({ children }) => {
  const location = useLocation()
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        return mergeSavedSettings(JSON.parse(saved))
      }
    } catch {
      /* ignore */
    }
    return JSON.parse(JSON.stringify(defaultSettings))
  })

  const firstRun = useRef(true)
  // Always holds the newest settings object so the Save button can persist the
  // exact value on screen without waiting for an effect.
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  // Baseline that is already stored: merged defaults + the last saved values.
  // Comparing against this (not raw localStorage) stops default/fallback fields
  // from making the page look dirty the moment it opens.
  const persistedRef = useRef(settings)

  useEffect(() => {
    document.title = titleForPath(settings, location.pathname)
  }, [settings.siteName, location.pathname])

  useEffect(() => {
    if (settings.siteName) {
      const setMeta = (selector, value) => {
        const el = document.querySelector(selector)
        if (el && value) el.setAttribute('content', value)
      }
      const description =
        settings.siteDescription ||
        'Shop kitchen and home appliances, electronics, lifestyle products and showpieces online in Bangladesh with fast home delivery from ' +
          `${settings.siteName}.`
      setMeta('meta[name="description"]', description)
      setMeta('meta[property="og:title"]', settings.siteName)
      setMeta('meta[property="og:description"]', description)
      setMeta('meta[property="og:site_name"]', settings.siteName)

      // Canonical / og:url follow the current page so shared links and search
      // engines point at the real address instead of a stale demo one.
      const pageUrl = `${window.location.origin}${window.location.pathname}`
      const setLink = (rel, href) => {
        let el = document.head.querySelector(`link[rel="${rel}"]`)
        if (!el) {
          el = document.createElement('link')
          el.setAttribute('rel', rel)
          document.head.appendChild(el)
        }
        el.setAttribute('href', href)
      }
      setLink('canonical', pageUrl)
      setMeta('meta[property="og:url"]', pageUrl)
      const ogImage =
        settings.siteLogo && /^https?:/i.test(settings.siteLogo)
          ? settings.siteLogo
          : `${window.location.origin}/images/hero/hero-1.jpg`
      setMeta('meta[property="og:image"]', ogImage)
    }
    // The first run only reflects data that was just loaded from the cloud;
    // saving it again would race the pre-render pull.
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    // Hold admin edits until the explicit Save button is pressed. Default and
    // fallback fields are part of the baseline, so an untouched page is clean.
    if (JSON.stringify(settings) === JSON.stringify(persistedRef.current)) {
      clearStaged('settings')
      return
    }
    stageStore('settings', settings)
  }, [settings])

  useEffect(() => {
    const reload = (event) => {
      const keys = event?.detail
      if (Array.isArray(keys) && keys.length > 0 && !keys.includes('settings')) return
      try {
        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved) {
          const next = mergeSavedSettings(JSON.parse(saved))
          persistedRef.current = next
          setSettings(next)
        }
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('gb:remote', reload)
    return () => window.removeEventListener('gb:remote', reload)
  }, [])

  const updateSettings = (updates) => {
    setSettings((prev) => ({ ...prev, ...updates }))
  }

  // Delivery charges
  const addDeliveryCharge = (charge) => {
    setSettings((prev) => ({
      ...prev,
      deliveryCharges: [
        ...(Array.isArray(prev.deliveryCharges) ? prev.deliveryCharges : []),
        { ...charge, id: Date.now() },
      ],
    }))
  }
  const updateDeliveryCharge = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      deliveryCharges: (Array.isArray(prev.deliveryCharges) ? prev.deliveryCharges : []).map((c) =>
        c.id === id ? { ...c, ...updates } : c
      ),
    }))
  }
  const deleteDeliveryCharge = (id) => {
    setSettings((prev) => ({
      ...prev,
      deliveryCharges: (Array.isArray(prev.deliveryCharges) ? prev.deliveryCharges : []).filter(
        (c) => c.id !== id
      ),
    }))
  }

  // Delivery slots
  const addDeliverySlot = (slot) => {
    setSettings((prev) => ({
      ...prev,
      deliverySlots: [
        ...(Array.isArray(prev.deliverySlots) ? prev.deliverySlots : []),
        { ...slot, id: Date.now() },
      ],
    }))
  }
  const updateDeliverySlot = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      deliverySlots: (Array.isArray(prev.deliverySlots) ? prev.deliverySlots : []).map((s) =>
        s.id === id ? { ...s, ...updates } : s
      ),
    }))
  }
  const deleteDeliverySlot = (id) => {
    setSettings((prev) => ({
      ...prev,
      deliverySlots: (Array.isArray(prev.deliverySlots) ? prev.deliverySlots : []).filter(
        (s) => s.id !== id
      ),
    }))
  }

  // Payment methods
  const updatePaymentMethod = (key, updates) => {
    setSettings((prev) => ({
      ...prev,
      paymentMethods: {
        ...(prev.paymentMethods || {}),
        [key]: { ...(prev.paymentMethods?.[key] || {}), ...updates },
      },
    }))
  }

  // Coupons
  const addCoupon = (coupon) => {
    setSettings((prev) => ({
      ...prev,
      coupons: [
        ...(Array.isArray(prev.coupons) ? prev.coupons : []),
        { ...coupon, id: Date.now(), usedCount: 0, createdAt: new Date().toISOString() },
      ],
    }))
  }
  const updateCoupon = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      coupons: (Array.isArray(prev.coupons) ? prev.coupons : []).map((c) =>
        c.id === id ? { ...c, ...updates } : c
      ),
    }))
  }
  const deleteCoupon = (id) => {
    setSettings((prev) => ({
      ...prev,
      coupons: (Array.isArray(prev.coupons) ? prev.coupons : []).filter((c) => c.id !== id),
    }))
  }

  // Notifications
  const addNotification = (notif) => {
    setSettings((prev) => ({
      ...prev,
      notifications: [{ ...notif, id: Date.now(), createdAt: new Date().toISOString() }, ...prev.notifications],
    }))
  }
  const deleteNotification = (id) => {
    setSettings((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }))
  }

  // Expenses
  const addExpense = (expense) => {
    setSettings((prev) => ({
      ...prev,
      expenses: [
        { ...expense, id: Date.now(), createdAt: new Date().toISOString() },
        ...(Array.isArray(prev.expenses) ? prev.expenses : []),
      ],
    }))
  }
  const updateExpense = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      expenses: (Array.isArray(prev.expenses) ? prev.expenses : []).map((e) =>
        String(e.id) === String(id)
          ? { ...e, ...updates, id: e.id, updatedAt: new Date().toISOString() }
          : e
      ),
    }))
  }
  const deleteExpense = (id) => {
    setSettings((prev) => ({
      ...prev,
      expenses: (Array.isArray(prev.expenses) ? prev.expenses : []).filter(
        (e) => String(e.id) !== String(id)
      ),
    }))
  }

  // Investments (owner capital records — separate from sales revenue)
  const addInvestment = (investment) => {
    setSettings((prev) => ({
      ...prev,
      investments: [
        { ...investment, id: Date.now(), createdAt: new Date().toISOString() },
        ...(Array.isArray(prev.investments) ? prev.investments : []),
      ],
    }))
  }
  const updateInvestment = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      investments: (Array.isArray(prev.investments) ? prev.investments : []).map((inv) =>
        String(inv.id) === String(id)
          ? { ...inv, ...updates, id: inv.id, updatedAt: new Date().toISOString() }
          : inv
      ),
    }))
  }
  const deleteInvestment = (id) => {
    setSettings((prev) => ({
      ...prev,
      investments: (Array.isArray(prev.investments) ? prev.investments : []).filter(
        (inv) => String(inv.id) !== String(id)
      ),
    }))
  }

  // Staff
  const addStaff = (staff) => {
    setSettings((prev) => ({
      ...prev,
      staff: [
        ...(Array.isArray(prev.staff) ? prev.staff : []),
        { ...staff, id: Date.now(), createdAt: new Date().toISOString() },
      ],
    }))
  }
  const updateStaff = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      staff: (Array.isArray(prev.staff) ? prev.staff : []).map((s) =>
        s.id === id ? { ...s, ...updates } : s
      ),
    }))
  }
  const deleteStaff = (id) => {
    setSettings((prev) => ({
      ...prev,
      staff: (Array.isArray(prev.staff) ? prev.staff : []).filter((s) => s.id !== id),
    }))
  }

  // Site Content
  const updateSiteContent = (updates) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: { ...prev.siteContent, ...updates },
    }))
  }
  const addHeroSlide = (slide) => {
    setSettings((prev) => {
      const slides = Array.isArray(prev.siteContent?.heroSlides) ? [...prev.siteContent.heroSlides] : []
      const updated = {
        ...prev,
        siteContent: {
          ...(prev.siteContent || {}),
          heroSlides: [...slides, { ...slide, id: Date.now() + Math.random() }],
        },
      }
      return updated
    })
  }
  const updateHeroSlide = (id, updates) => {
    setSettings((prev) => {
      const slides = Array.isArray(prev.siteContent?.heroSlides) ? prev.siteContent.heroSlides : []
      const updated = {
        ...prev,
        siteContent: {
          ...(prev.siteContent || {}),
          heroSlides: slides.map((s) => (String(s.id) === String(id) ? { ...s, ...updates } : s)),
        },
      }
      return updated
    })
  }
  const deleteHeroSlide = (id) => {
    setSettings((prev) => {
      const slides = Array.isArray(prev.siteContent?.heroSlides) ? prev.siteContent.heroSlides : []
      const updated = {
        ...prev,
        siteContent: {
          ...(prev.siteContent || {}),
          heroSlides: slides.filter((s) => String(s.id) !== String(id)),
        },
      }
      return updated
    })
  }
  const addSideBanner = (banner) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: {
        ...(prev.siteContent || {}),
        sideBanners: [
          ...(Array.isArray(prev.siteContent?.sideBanners) ? prev.siteContent.sideBanners : []),
          { ...banner, id: Date.now() + Math.random() },
        ],
      },
    }))
  }
  const updateSideBanner = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: {
        ...prev.siteContent,
        sideBanners: (Array.isArray(prev.siteContent?.sideBanners) ? prev.siteContent.sideBanners : []).map(
          (b) => (b.id === id ? { ...b, ...updates } : b)
        ),
      },
    }))
  }
  const deleteSideBanner = (id) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: {
        ...prev.siteContent,
        sideBanners: (Array.isArray(prev.siteContent?.sideBanners) ? prev.siteContent.sideBanners : []).filter(
          (b) => String(b.id) !== String(id)
        ),
      },
    }))
  }
  const addPromoBanner = (banner) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: {
        ...(prev.siteContent || {}),
        promoBanners: [
          ...(Array.isArray(prev.siteContent?.promoBanners) ? prev.siteContent.promoBanners : []),
          { ...banner, id: Date.now() + Math.random() },
        ],
      },
    }))
  }
  const updatePromoBanner = (id, updates) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: {
        ...prev.siteContent,
        promoBanners: (Array.isArray(prev.siteContent?.promoBanners) ? prev.siteContent.promoBanners : []).map(
          (b) => (b.id === id ? { ...b, ...updates } : b)
        ),
      },
    }))
  }
  const deletePromoBanner = (id) => {
    setSettings((prev) => ({
      ...prev,
      siteContent: {
        ...prev.siteContent,
        promoBanners: (Array.isArray(prev.siteContent?.promoBanners) ? prev.siteContent.promoBanners : []).filter(
          (b) => String(b.id) !== String(id)
        ),
      },
    }))
  }

  // Home layout
  const updateHomeLayout = (layout) => {
    setSettings((prev) => ({ ...prev, homeLayout: layout }))
  }
  const reorderHomeLayout = (newLayout) => {
    const reordered = newLayout.map((item, idx) => ({ ...item, order: idx, enabled: item.enabled !== false }))
    setSettings((prev) => ({ ...prev, homeLayout: reordered }))
  }
  const toggleHomeSection = (id) => {
    setSettings((prev) => {
      const layout = prev.homeLayout || defaultHomeLayout
      return {
        ...prev,
        homeLayout: layout.map((item) =>
          item.id === id ? { ...item, enabled: item.enabled === false ? true : false } : item
        ),
      }
    })
  }
  const updateHomeSection = (id, updates) => {
    setSettings((prev) => {
      const layout = prev.homeLayout || defaultHomeLayout
      return {
        ...prev,
        homeLayout: layout.map((item) =>
          item.id === id ? { ...item, ...updates } : item
        ),
      }
    })
  }
  const removeHomeSection = (id) => {
    setSettings((prev) => {
      const layout = prev.homeLayout || defaultHomeLayout
      return {
        ...prev,
        homeLayout: layout.filter((item) => item.id !== id).map((item, idx) => ({ ...item, order: idx })),
      }
    })
  }
  // Appends a new section to the end of the home page layout. Only the
  // `productRow` and `categories` types are offered from the admin UI, but any
  // type Home.jsx can render is accepted.
  const addHomeSection = (section) => {
    const id = section?.id || `${section?.type || 'section'}_${Date.now()}`
    setSettings((prev) => {
      const current = Array.isArray(prev.homeLayout) ? prev.homeLayout : defaultHomeLayout
      const order =
        current.reduce((max, item) => Math.max(max, Number(item.order) || 0), -1) + 1
      return {
        ...prev,
        homeLayout: [...current, { ...section, id, order, enabled: true }],
      }
    })
    return id
  }

  // Explicit save used by the admin Save bars (no auto-save anywhere).
  const saveSettingsNow = () => {
    persistedRef.current = settingsRef.current
    stageStore('settings', settingsRef.current)
    return commitStaged('settings')
  }

  const value = {
    settings,
    saveSettingsNow,
    updateSettings,
    updateSiteContent,
    updateHeroSlide,
    addHeroSlide,
    deleteHeroSlide,
    updateSideBanner,
    deleteSideBanner,
    addSideBanner,
    updatePromoBanner,
    deletePromoBanner,
    addPromoBanner,
    addDeliveryCharge,
    updateDeliveryCharge,
    deleteDeliveryCharge,
    addDeliverySlot,
    updateDeliverySlot,
    deleteDeliverySlot,
    updatePaymentMethod,
    addCoupon,
    updateCoupon,
    deleteCoupon,
    addNotification,
    deleteNotification,
    addExpense,
    updateExpense,
    deleteExpense,
    addInvestment,
    updateInvestment,
    deleteInvestment,
    addStaff,
    updateStaff,
    deleteStaff,
    updateHomeLayout,
    reorderHomeLayout,
    toggleHomeSection,
    updateHomeSection,
    removeHomeSection,
    addHomeSection,
  }

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
