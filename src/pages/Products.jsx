import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Filter, Loader2, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import ProductCard from '../components/ProductCard'
import { Breadcrumbs, EmptyState, PageBanner, SectionHeading } from '../components/ui'
import { getMergedBrands } from '../utils/mergeBrands'
import { getMergedCategories } from '../utils/mergeCategories'
import { bilingualCategoryLabel } from '../../shared/category-translations.js'
import { useProducts } from '../context/ProductsContext'
import { useLanguage } from '../i18n/LanguageContext'
import { useSettings } from '../context/SettingsContext'
import { getFlashSaleProducts } from '../utils/flashSale'
import { trackSearch } from '../utils/analytics'
import {
  getRecommendations,
  recordCategoryInterest,
  recordSearchInterest,
} from '../services/recommendations'

const PAGE_SIZE = 12
const PAGE_WINDOW = 5

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

const scrollPageTop = () => {
  try {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  } catch {
    window.scrollTo(0, 0)
  }
}

// A new random order is chosen on every full page load, but stays the same
// while the visitor moves between /shop pages or opens a product and comes
// back. Sorting by price/latest/best still overrides this.
const SHOP_SHUFFLE_SEED = Math.random()

const seededShuffle = (items, seed) => {
  let state = Math.floor(seed * 4294967296) >>> 0
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const next = [...items]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const temp = next[i]
    next[i] = next[j]
    next[j] = temp
  }
  return next
}

const flagOptions = [
  { id: 'offered', en: 'On sale', bn: 'ছাড়ে আছে' },
  { id: 'best', en: 'Best selling', bn: 'বেস্ট সেলিং' },
  { id: 'new', en: 'New arrivals', bn: 'নতুন এসেছে' },
  { id: 'organic', en: 'Organic', bn: 'অর্গানিক' },
  { id: 'premium', en: 'Premium', bn: 'প্রিমিয়াম' },
  { id: 'inStock', en: 'In stock only', bn: 'শুধু স্টকে থাকা' },
]

const matchesFlag = (product, flag) => {
  if (flag === 'offered') return product.oldPrice > product.price
  if (flag === 'best') return product.topSelling || product.top || product.badges?.includes('Best Selling')
  if (flag === 'new') return product.badges?.includes('New Arrival')
  if (flag === 'organic') return product.badges?.includes('Organic') || product.category === 'organic'
  if (flag === 'premium') return product.badges?.includes('Premium')
  if (flag === 'inStock') return Number(product.stock) > 0
  return true
}

const filterByFlagsBrandsPrice = (list, { flags = [], brands = [], priceMin = '', priceMax = '' } = {}) => {
  let next = list
  if (flags.length) next = next.filter((p) => flags.every((flag) => matchesFlag(p, flag)))
  if (brands.length) next = next.filter((p) => brands.includes(p.brand))
  const min = Number(priceMin) || 0
  const max = Number(priceMax) || Infinity
  return next.filter((p) => p.price >= min && p.price <= max && (max > 0 || min === 0))
}

const checkClass =
  'h-[18px] w-[18px] shrink-0 rounded border-gray-300 text-brand accent-brand focus:ring-brand sm:h-4 sm:w-4'

const FiltersPanel = ({
  selectedFlags,
  toggleFlag,
  selectedBrands,
  toggleBrand,
  brands,
  priceMin,
  priceMax,
  setPriceMin,
  setPriceMax,
  onClear,
  t,
  tx,
  showHeader = true,
}) => (
  <div className="space-y-5">
    {showHeader && (
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-ink">{t('shop.filters')}</h2>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-[36px] items-center text-[11px] font-semibold text-brand hover:underline sm:min-h-0"
        >
          {t('shop.clearAll')}
        </button>
      </div>
    )}

    <div className={showHeader ? 'border-t border-gray-100 pt-4' : ''}>
      <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-ink">{t('shop.productFlags')}</h3>
      <ul className="space-y-2">
        {flagOptions.map((flag) => (
          <li key={flag.id}>
            <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-[13px] text-ink-muted hover:text-ink">
              <input
                type="checkbox"
                className={checkClass}
                checked={selectedFlags.includes(flag.id)}
                onChange={() => toggleFlag(flag.id)}
              />
              {tx(flag.en, flag.bn)}
            </label>
          </li>
        ))}
      </ul>
    </div>

    <div className="border-t border-gray-100 pt-4">
      <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-ink">{t('shop.priceRange')}</h3>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min="0"
          value={priceMin}
          onChange={(e) => setPriceMin(e.target.value)}
          placeholder={t('shop.min')}
          className="input px-2 py-1.5 text-xs"
          aria-label={t('shop.min')}
        />
        <span className="text-gray-400">–</span>
        <input
          type="number"
          inputMode="numeric"
          min="0"
          value={priceMax}
          onChange={(e) => setPriceMax(e.target.value)}
          placeholder={t('shop.max')}
          className="input px-2 py-1.5 text-xs"
          aria-label={t('shop.max')}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[
          [0, 500],
          [500, 1000],
          [1000, 2000],
          [2000, 5000],
        ].map(([min, max]) => (
          <button
            key={`${min}-${max}`}
            type="button"
            onClick={() => {
              setPriceMin(String(min))
              setPriceMax(String(max))
            }}
            className="inline-flex min-h-[40px] items-center rounded-full border border-gray-200 px-3 py-1.5 text-[11px] font-medium text-ink-muted transition hover:border-brand hover:text-brand sm:min-h-[30px] sm:px-2.5 sm:py-1 sm:text-[10.5px]"
          >
            ৳{min} – ৳{max}
          </button>
        ))}
      </div>
    </div>

    {brands.length > 0 && (
      <div className="border-t border-gray-100 pt-4">
        <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-ink">{t('shop.brands')}</h3>
        <ul className="space-y-2">
          {brands.map((brand) => (
            <li key={brand.slug}>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[13px] text-ink-muted hover:text-ink sm:min-h-[34px] sm:gap-2">
                <input
                  type="checkbox"
                  className={checkClass}
                  checked={selectedBrands.includes(brand.name)}
                  onChange={() => toggleBrand(brand.name)}
                />
                {brand.name}
              </label>
            </li>
          ))}
        </ul>
      </div>
    )}
  </div>
)

const Products = () => {
  const { categorySlug, subSlug } = useParams()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { products, searchProducts, refreshProducts } = useProducts()
  const { t, tx } = useLanguage()
  const { settings } = useSettings()

  const isSearch = location.pathname.startsWith('/search')
  const isOffer = location.pathname.startsWith('/offer-zone')
  const isShop = !isSearch && !isOffer && !categorySlug && !subSlug
  const q = isSearch ? searchParams.get('q') || '' : ''
  const [searchInput, setSearchInput] = useState(q)
  const [sort, setSort] = useState(searchParams.get('sort') || 'default')
  const [selectedFlags, setSelectedFlags] = useState(
    searchParams.get('flag') ? [searchParams.get('flag')] : []
  )
  const [selectedBrands, setSelectedBrands] = useState(
    searchParams.get('brand') ? [searchParams.get('brand')] : []
  )
  const [priceMin, setPriceMin] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [page, setPage] = useState(1)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draftFilters, setDraftFilters] = useState({
    flags: [],
    brands: [],
    min: '',
    max: '',
  })
  const [refreshing, setRefreshing] = useState(false)

  // includeEmpty: a saved category with no product yet must still show its own
  // title and empty state instead of falling back to “All products”.
  const category = categorySlug
    ? getMergedCategories({ includeEmpty: true }).find((c) => c.slug === categorySlug)
    : null
  const subcategory =
    categorySlug && subSlug
      ? (category?.children || []).find((ch) => ch.slug === subSlug) || null
      : null

  useEffect(() => {
    setSearchInput(q)
  }, [q])

  // Feed the on-device recommendation model with what this visitor searches
  // for. Only real search queries are stored, never account details.
  useEffect(() => {
    if (isSearch && q.trim().length >= 2) recordSearchInterest(q)
  }, [isSearch, q])

  // Opening a category (or subcategory) is a softer taste signal, used when a
  // visitor browses but never opens a product page.
  useEffect(() => {
    if (categorySlug) recordCategoryInterest(categorySlug, subSlug || '')
  }, [categorySlug, subSlug])

  useEffect(() => {
    setPage(1)
  }, [categorySlug, subSlug, q, sort, selectedFlags, selectedBrands, priceMin, priceMax])

  // Mobile filter drawer: keep the page behind it from scrolling and let the
  // phone's back/escape habit close the sheet.
  useEffect(() => {
    if (!filtersOpen) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (event) => {
      if (event.key === 'Escape') setFiltersOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [filtersOpen])

  const toggleFlag = (flag) =>
    setSelectedFlags((prev) => (prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag]))

  const toggleBrand = (brand) =>
    setSelectedBrands((prev) => (prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]))

  const clearFilters = () => {
    setSelectedFlags([])
    setSelectedBrands([])
    setPriceMin('')
    setPriceMax('')
  }

  const clearSearch = () => {
    setSearchInput('')
    const next = new URLSearchParams(searchParams)
    next.delete('q')
    setSearchParams(next)
  }

  const clearAllRefinements = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('q')
    next.delete('flag')
    next.delete('brand')
    if (next.toString() !== searchParams.toString()) {
      if (q) setSearchInput('')
      setSearchParams(next, { replace: true })
    }
    clearFilters()
  }

  const openFilters = () => {
    setDraftFilters({
      flags: selectedFlags,
      brands: selectedBrands,
      min: priceMin,
      max: priceMax,
    })
    setFiltersOpen(true)
  }

  const toggleDraftFlag = (flag) =>
    setDraftFilters((prev) => ({
      ...prev,
      flags: prev.flags.includes(flag)
        ? prev.flags.filter((f) => f !== flag)
        : [...prev.flags, flag],
    }))

  const toggleDraftBrand = (brand) =>
    setDraftFilters((prev) => ({
      ...prev,
      brands: prev.brands.includes(brand)
        ? prev.brands.filter((b) => b !== brand)
        : [...prev.brands, brand],
    }))

  const clearDraftFilters = () =>
    setDraftFilters({ flags: [], brands: [], min: '', max: '' })

  const applyDraftFilters = () => {
    setSelectedFlags(draftFilters.flags)
    setSelectedBrands(draftFilters.brands)
    setPriceMin(draftFilters.min)
    setPriceMax(draftFilters.max)
    setFiltersOpen(false)
  }

  // Everything selected through the route and search box, before the filter
  // panel is applied. Shared by the live results, the sidebar and the mobile
  // drawer's result preview.
  const scopeList = useMemo(() => {
    let list = products

    if (isOffer) {
      // Offer Zone is the "View Offers" destination of the home Flash Sale.
      // It must include every live flash-sale product (not only products with
      // an oldPrice), followed by the normal discounted products. Without this
      // the extra flash-sale items were invisible once oldPrice was cleared.
      const flashItems = getFlashSaleProducts(products, settings.flashSale)
      const flashIds = new Set(flashItems.map((p) => String(p.id)))
      const discounted = list.filter(
        (p) => Number(p.oldPrice) > Number(p.price) && !flashIds.has(String(p.id))
      )
      list = [...flashItems, ...discounted]
    }
    if (categorySlug) list = list.filter((p) => p.category === categorySlug)
    if (subSlug) list = list.filter((p) => p.subcategory === subSlug)
    if (q) {
      const searchedIds = new Set(searchProducts(q).map((p) => p.id))
      list = list.filter((p) => searchedIds.has(p.id))
    }
    return list
  }, [products, isOffer, categorySlug, subSlug, q, searchProducts, settings.flashSale])

  const filtered = useMemo(() => {
    const list = filterByFlagsBrandsPrice(scopeList, {
      flags: selectedFlags,
      brands: selectedBrands,
      priceMin,
      priceMax,
    })

    const sorted = [...list]
    if (isShop && sort === 'default') {
      // Randomised product order on the main /shop page. It is seeded so that
      // paging, filters and re-renders keep the same order; the seed changes on
      // a full page reload.
      return seededShuffle(sorted, SHOP_SHUFFLE_SEED)
    }
    if (sort === 'price-low') sorted.sort((a, b) => a.price - b.price)
    else if (sort === 'price-high') sorted.sort((a, b) => b.price - a.price)
    else if (sort === 'latest') sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    else if (sort === 'best') sorted.sort((a, b) => (b.sold || 0) - (a.sold || 0))
    return sorted
  }, [scopeList, isShop, selectedFlags, selectedBrands, priceMin, priceMax, sort])

  const draftCount = useMemo(
    () =>
      filtersOpen
        ? filterByFlagsBrandsPrice(scopeList, {
            flags: draftFilters.flags,
            brands: draftFilters.brands,
            priceMin: draftFilters.min,
            priceMax: draftFilters.max,
          }).length
        : 0,
    [filtersOpen, scopeList, draftFilters]
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  // Show only five page numbers at a time (1–5, 6–10, …) so a long catalogue
  // does not produce a 24-button row. Previous/Next still move one page.
  const windowStart = Math.floor((safePage - 1) / PAGE_WINDOW) * PAGE_WINDOW + 1
  const windowEnd = Math.min(totalPages, windowStart + PAGE_WINDOW - 1)
  const pageNumbers = Array.from(
    { length: Math.max(0, windowEnd - windowStart + 1) },
    (_, i) => windowStart + i
  )

  // A pasted product description must not turn the page heading into a wall
  // of text; the full query stays in the search field and the URL.
  const queryLabel = q.length > 60 ? `${q.slice(0, 60).trim()}…` : q
  const title = q
    ? `${t('shop.searchResults')} “${queryLabel}”`
    : isSearch
      ? t('shop.searchTitle')
      : isOffer
        ? t('nav.offerZone')
        : subcategory
          ? bilingualCategoryLabel(subcategory.name, subcategory.name_bn)
          : category
            ? tx(category.name, category.name_bn)
            : t('shop.title')

  const subtitle = q
    ? `${filtered.length} ${t('shop.results')}`
    : isOffer
      ? tx('Limited-time savings across the store', 'স্টোরজুড়ে সীমিত সময়ের ছাড়')
      : category
        ? tx(
            `Explore our ${category.name.toLowerCase()} collection`,
            `আমাদের ${category.name_bn} কালেকশন দেখুন`
          )
        : tx(
            'Appliances, electronics, lifestyle products and more — all in one place',
            'অ্যাপ্লায়েন্স, ইলেকট্রনিকস, লাইফস্টাইল পণ্য ও আরও অনেক কিছু — এক জায়গায়'
          )

  const breadcrumbs = [
    { label: t('common.home'), to: '/' },
    { label: t('nav.shop'), to: '/shop' },
    ...(category ? [{ label: tx(category.name, category.name_bn), to: `/collections/${category.slug}` }] : []),
    ...(subcategory
      ? [{ label: bilingualCategoryLabel(subcategory.name, subcategory.name_bn) }]
      : []),
    ...(isSearch ? [{ label: t('nav.search') }] : []),
    ...(isOffer ? [{ label: t('nav.offerZone') }] : []),
  ]

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    const value = searchInput.trim()
    trackSearch(value)
    setSearchParams(value ? { q: value } : {})
  }

  const handleSort = (value) => {
    setSort(value)
    const next = new URLSearchParams(searchParams)
    if (value === 'default') next.delete('sort')
    else next.set('sort', value)
    setSearchParams(next, { replace: true })
  }

  const handleRefreshProducts = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await refreshProducts()
    } finally {
      setRefreshing(false)
    }
  }

  const hasPriceFilter = priceMin !== '' || priceMax !== ''
  const activeFilterCount =
    selectedFlags.length + selectedBrands.length + (hasPriceFilter ? 1 : 0)
  const hasActiveFilters = activeFilterCount > 0
  const hasActiveRefinements = Boolean(q) || hasActiveFilters

  const priceChipLabel =
    priceMin !== '' && priceMax !== ''
      ? t('shop.priceBetween', { min: priceMin, max: priceMax })
      : priceMin !== ''
        ? t('shop.priceFrom', { min: priceMin })
        : t('shop.priceUpTo', { max: priceMax })

  const flagLabel = (id) => {
    const flag = flagOptions.find((item) => item.id === id)
    return flag ? tx(flag.en, flag.bn) : id
  }

  const activeChips = [
    ...(q ? [{ key: 'query', label: `“${queryLabel}”`, onRemove: clearSearch }] : []),
    ...selectedFlags.map((flag) => ({
      key: `flag-${flag}`,
      label: flagLabel(flag),
      onRemove: () => toggleFlag(flag),
    })),
    ...selectedBrands.map((brand) => ({
      key: `brand-${brand}`,
      label: brand,
      onRemove: () => toggleBrand(brand),
    })),
    ...(hasPriceFilter
      ? [
          {
            key: 'price',
            label: priceChipLabel,
            onRemove: () => {
              setPriceMin('')
              setPriceMax('')
            },
          },
        ]
      : []),
  ]

  const brandsList = getMergedBrands()

  const panelProps = {
    selectedFlags,
    toggleFlag,
    selectedBrands,
    toggleBrand,
    brands: brandsList,
    priceMin,
    priceMax,
    setPriceMin,
    setPriceMax,
    onClear: clearFilters,
    t,
    tx,
  }

  const draftPanelProps = {
    selectedFlags: draftFilters.flags,
    toggleFlag: toggleDraftFlag,
    selectedBrands: draftFilters.brands,
    toggleBrand: toggleDraftBrand,
    brands: brandsList,
    priceMin: draftFilters.min,
    priceMax: draftFilters.max,
    setPriceMin: (value) => setDraftFilters((prev) => ({ ...prev, min: value })),
    setPriceMax: (value) => setDraftFilters((prev) => ({ ...prev, max: value })),
    onClear: clearDraftFilters,
    t,
    tx,
    showHeader: false,
  }

  // Real catalog alternatives for a zero-result screen, so the shopper is not
  // left at a dead end. Never uses demo or invented products.
  const alternativeProducts = useMemo(
    () => (pageItems.length === 0 && products.length > 0 ? getRecommendations(products, 4).items : []),
    [pageItems.length, products]
  )

  const categoryIdeas = useMemo(() => {
    if (pageItems.length > 0 || products.length === 0) return []
    const used = new Set(products.map((p) => p.category).filter(Boolean))
    const usedSubs = new Set(products.map((p) => p.subcategory).filter(Boolean))
    return getMergedCategories({ includeEmpty: true })
      .filter(
        (item) =>
          used.has(item.slug) ||
          (item.children || []).some((child) => used.has(child.slug) || usedSubs.has(child.slug))
      )
      .slice(0, 12)
  }, [pageItems.length, products])

  return (
    <div className="pb-6">
      {!isSearch && (
        <div className="container-gb pt-3">
          <PageBanner
            title={title}
            subtitle={subtitle}
            image={
              isOffer
                ? settings.pageBanners?.offer || ''
                : settings.pageBanners?.shop || ''
            }
          />
        </div>
      )}

      <div className="container-gb">
        <Breadcrumbs items={breadcrumbs} />

        {isSearch && (
          <div className="mb-4">
            <form
              onSubmit={handleSearchSubmit}
              role="search"
              className="flex h-11 items-center overflow-hidden rounded-md border border-gray-200 bg-cream focus-within:border-brand"
            >
              <Search size={18} className="ml-3 shrink-0 text-gray-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('common.searchPlaceholder')}
                aria-label={t('shop.searchInputLabel')}
                enterKeyHint="search"
                className="h-full w-full min-w-0 bg-transparent px-2.5 text-sm outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label={t('shop.clearSearch')}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-gray-500 transition hover:bg-white hover:text-ink"
                >
                  <X size={16} />
                </button>
              )}
              <button
                type="submit"
                aria-label={t('common.searchProducts')}
                className="h-full shrink-0 bg-brand px-4 text-white"
              >
                <Search size={17} />
              </button>
            </form>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="min-w-0 break-words text-base font-bold text-ink sm:text-lg">{title}</h1>
              <span className="text-xs text-ink-muted">
                · {filtered.length} {t('shop.results')}
              </span>
              <Link to="/shop" className="ml-auto text-xs font-semibold text-brand hover:underline">
                {t('shop.viewAllProducts')}
              </Link>
            </div>
            {!q && (
              <p className="mt-1.5 text-xs text-ink-muted">{t('shop.searchEmptyPrompt')}</p>
            )}
          </div>
        )}

        {category && category.children.length > 0 && (
          <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
            <Link
              to={`/collections/${category.slug}`}
              className={`inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition sm:min-h-[32px] sm:px-3 ${
                !subSlug
                  ? 'border-brand bg-brand text-white'
                  : 'border-gray-200 bg-white text-ink-muted hover:border-brand hover:text-brand'
              }`}
            >
              {t('shop.all')}
            </Link>
            {category.children.map((child) => (
              <Link
                key={child.slug}
                to={`/collections/${category.slug}/${child.slug}`}
                className={`inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition sm:min-h-[32px] sm:px-3 ${
                  subSlug === child.slug
                    ? 'border-brand bg-brand text-white'
                    : 'border-gray-200 bg-white text-ink-muted hover:border-brand hover:text-brand'
                }`}
              >
                {bilingualCategoryLabel(child.name, child.name_bn)}
              </Link>
            ))}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
          {/* Desktop sidebar */}
          <aside className="hidden lg:block">
            <div className="sticky top-[150px] rounded-lg border border-gray-100 bg-white p-4 shadow-card">
              <FiltersPanel {...panelProps} />
            </div>
          </aside>

          <section className="min-w-0">
            <div className="mb-3 rounded-lg border border-gray-100 bg-white px-3 py-2.5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={openFilters}
                    aria-label={t('shop.openFilters')}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-gray-200 px-3 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand lg:hidden"
                  >
                    <SlidersHorizontal size={14} />
                    {t('shop.filters')}
                    {activeFilterCount > 0 && (
                      <span className="grid h-4 min-w-[16px] place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-none text-white">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                  <p className="hidden text-xs text-ink-muted sm:block">
                    {t('shop.showing')} <span className="font-semibold text-ink">{pageItems.length}</span>{' '}
                    {t('shop.of')} <span className="font-semibold text-ink">{filtered.length}</span>{' '}
                    {t('shop.results')}
                  </p>
                  <p className="text-xs text-ink-muted sm:hidden">
                    {filtered.length} {t('shop.results')}
                  </p>
                </div>
                <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <Filter size={13} className="hidden sm:block" />
                  <span className="hidden sm:inline">{t('shop.sortBy')}:</span>
                  <select
                    value={sort}
                    onChange={(e) => handleSort(e.target.value)}
                    aria-label={t('shop.sortLabel')}
                    className="min-h-[44px] max-w-[170px] rounded border border-gray-200 bg-white px-2 py-1.5 text-xs font-semibold text-ink outline-none focus:border-brand sm:min-h-[36px]"
                  >
                    <option value="default">{t('shop.sortDefault')}</option>
                    <option value="latest">{t('shop.sortLatest')}</option>
                    <option value="price-low">{t('shop.sortPriceLow')}</option>
                    <option value="price-high">{t('shop.sortPriceHigh')}</option>
                    <option value="best">{t('shop.sortBest')}</option>
                  </select>
                </label>
              </div>

              {activeChips.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                    {t('shop.activeFilters')}:
                  </span>
                  {activeChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={chip.onRemove}
                      aria-label={`${t('shop.removeFilter')}: ${chip.label}`}
                      className="inline-flex min-h-[40px] max-w-full items-center gap-1 rounded-full border border-brand/30 bg-brand-light px-3 py-1.5 text-[11px] font-semibold text-brand-dark transition hover:border-brand sm:min-h-[32px] sm:px-2.5 sm:py-1"
                    >
                      <span className="max-w-[180px] truncate">{chip.label}</span>
                      <X size={12} className="shrink-0" />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={clearAllRefinements}
                    className="ml-auto inline-flex min-h-[40px] items-center text-[11px] font-semibold text-ink-muted hover:text-brand sm:min-h-[32px]"
                  >
                    {t('shop.clearAll')}
                  </button>
                </div>
              )}
            </div>

            {pageItems.length === 0 ? (
              <div>
                {products.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title={t('shop.noProducts')}
                    subtitle={t('shop.noProductsSub')}
                    action={
                      <button
                        type="button"
                        onClick={handleRefreshProducts}
                        disabled={refreshing}
                        className="btn-primary"
                      >
                        {refreshing ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                        {refreshing ? t('common.loading') : t('shop.reloadProducts')}
                      </button>
                    }
                  />
                ) : (
                  <>
                    <EmptyState
                      icon={Search}
                      title={t('shop.noProducts')}
                      subtitle={
                        hasActiveFilters
                          ? `${t('shop.noProductsSub')} ${t('shop.noResultsFilterTip')}`
                          : t('shop.noResultsTip')
                      }
                      action={
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {hasActiveRefinements && (
                            <button type="button" onClick={clearAllRefinements} className="btn-primary">
                              {t('shop.clearAll')}
                            </button>
                          )}
                          {!isShop && (
                            <Link to="/shop" className={hasActiveRefinements ? 'btn-outline' : 'btn-primary'}>
                              {t('shop.viewAllProducts')}
                            </Link>
                          )}
                        </div>
                      }
                    />

                    {categoryIdeas.length > 0 && (
                      <div className="mt-2 rounded-lg border border-gray-100 bg-white p-4 shadow-card">
                        <h2 className="text-sm font-bold text-ink">{t('shop.browseCategories')}</h2>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {categoryIdeas.map((item) => (
                            <Link
                              key={item.slug}
                              to={`/collections/${item.slug}`}
                              className="inline-flex min-h-[40px] items-center rounded-full border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-ink-muted transition hover:border-brand hover:text-brand sm:min-h-[32px] sm:px-3"
                            >
                              {tx(item.name, item.name_bn || item.name)}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {alternativeProducts.length > 0 && (
                      <section className="mt-8">
                        <SectionHeading title={t('shop.youMayLike')} href="/shop" />
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                          {alternativeProducts.map((product) => (
                            <ProductCard key={product.id} product={product} />
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {pageItems.map((product, index) => (
                  <ProductCard key={product.id} product={product} priority={index < 4} />
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPage(Math.max(1, safePage - 1))
                    scrollPageTop()
                  }}
                  disabled={safePage === 1}
                  className="inline-flex min-h-[40px] items-center rounded border border-gray-200 px-3 py-1.5 text-xs font-semibold text-ink-muted transition hover:border-brand hover:text-brand disabled:opacity-40 sm:min-h-0"
                >
                  {t('shop.previous')}
                </button>
                {pageNumbers.map((number) => (
                  <button
                    key={number}
                    type="button"
                    onClick={() => {
                      setPage(number)
                      scrollPageTop()
                    }}
                    className={`grid h-10 w-10 place-items-center rounded text-xs font-semibold transition sm:h-8 sm:w-8 ${
                      number === safePage
                        ? 'bg-brand text-white'
                        : 'border border-gray-200 text-ink-muted hover:border-brand hover:text-brand'
                    }`}
                  >
                    {number}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPage(Math.min(totalPages, safePage + 1))
                    scrollPageTop()
                  }}
                  disabled={safePage === totalPages}
                  className="inline-flex min-h-[40px] items-center rounded border border-gray-200 px-3 py-1.5 text-xs font-semibold text-ink-muted transition hover:border-brand hover:text-brand disabled:opacity-40 sm:min-h-0"
                >
                  {t('shop.next')}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mobile filter drawer */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-[60] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('shop.filters')}
        >
          <button
            type="button"
            tabIndex={-1}
            className="absolute inset-0 h-full w-full bg-black/45"
            aria-label={t('shop.closeFilters')}
            onClick={() => setFiltersOpen(false)}
          />
          <div className="absolute bottom-0 left-0 right-0 flex max-h-[88vh] animate-slide-up flex-col overflow-hidden rounded-t-2xl bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-ink">{t('shop.filters')}</h2>
                {draftCount !== filtered.length && (
                  <span className="rounded-full bg-brand-light px-2 py-0.5 text-[11px] font-semibold text-brand-dark">
                    {draftCount} {t('shop.results')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="grid h-10 w-10 place-items-center rounded-full text-ink-muted hover:bg-gray-100"
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              <FiltersPanel {...draftPanelProps} />
            </div>
            <div className="flex items-center gap-2 border-t border-gray-100 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={clearDraftFilters}
                className="btn-outline shrink-0 px-3 py-2.5 text-xs"
              >
                {t('shop.clearAll')}
              </button>
              <button
                type="button"
                onClick={applyDraftFilters}
                className="btn-primary min-w-0 flex-1 py-2.5 text-sm"
              >
                {t('shop.applyCount', { count: draftCount })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Products
