import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ChevronDown,
  Headphones,
  Quote,
  RotateCcw,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import HeroSlider from '../components/HeroSlider'
import FlashSaleSection from '../components/FlashSaleSection'
import ProductCard from '../components/ProductCard'
import SafeImage from '../components/SafeImage'
import { RatingStars, SectionHeading, formatTaka } from '../components/ui'
import { useProducts } from '../context/ProductsContext'
import { useReview } from '../context/ReviewContext'
import { useLanguage } from '../i18n/LanguageContext'
import { useSettings } from '../context/SettingsContext'
import { getMergedCategories } from '../utils/mergeCategories'
import { getMergedBrands } from '../utils/mergeBrands'
import { getFlashSaleProducts } from '../utils/flashSale'
import { getRecommendations } from '../services/recommendations'
import { isDemoAsset } from '../utils/media'
import { safeHref } from '../utils/links'
import { normalizePromoFit } from '../../shared/promo-fit.js'

const ProductRow = ({ title, subtitle, items, href, linkLabel, priority = false }) => {
  if (!items.length) return null
  return (
    <section className="container-gb mt-10">
      <SectionHeading title={title} subtitle={subtitle} href={href} linkLabel={linkLabel} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {items.map((product, index) => (
          <ProductCard key={product.id} product={product} priority={priority && index < 4} />
        ))}
      </div>
    </section>
  )
}

const Home = () => {
  const { products } = useProducts()
  const { reviews } = useReview()
  const { t, tx } = useLanguage()
  const { settings } = useSettings()
  const [categories, setCategories] = useState([])
  const [brandsList, setBrandsList] = useState([])
  const [visibleCounts, setVisibleCounts] = useState({})
  const sideBanners = (settings.siteContent?.sideBanners || []).filter(
    (banner) => banner?.image && !isDemoAsset(banner.image)
  )
  const promoBanners = (settings.siteContent?.promoBanners || []).filter(
    (banner) => banner?.image && !isDemoAsset(banner.image)
  )
  const rawPromoHeight = Math.round(Number(settings.siteContent?.promoHeight) || 240)
  const promoHeight = Math.min(480, Math.max(120, rawPromoHeight))
  const homeLayout = [...(settings.homeLayout || [])]
    .map((item, idx) => ({ order: idx, enabled: true, ...item }))
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .filter((s) => s.enabled !== false)

  // Section link labels saved before the bilingual field existed fall back to
  // the built-in translations instead of showing English in Bangla mode.
  const sectionLinkLabel = (section) => {
    if (section.linkLabelBn) return tx(section.linkLabel, section.linkLabelBn)
    const label = String(section.linkLabel || '').trim()
    if (!label) return null
    if (/^view all categories$/i.test(label)) return t('home.viewAllCategories')
    if (/^view all$/i.test(label)) return t('common.viewAll')
    return label
  }

  useEffect(() => {
    const load = () => {
      setCategories(getMergedCategories())
      setBrandsList(getMergedBrands())
    }
    load()
    const handleStorage = () => load()
    window.addEventListener('storage', handleStorage)
    window.addEventListener('focus', handleStorage)
    window.addEventListener('gb:remote', handleStorage)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('focus', handleStorage)
      window.removeEventListener('gb:remote', handleStorage)
    }
  }, [])

  const flashProducts = getFlashSaleProducts(products, settings.flashSale)
  // The admin form saves the "শীর্ষ পণ্যে দেখান" checkbox as `top`; older
  // catalog items carry the derived `topSelling` flag, and products with the
  // "Best Selling" badge count as best-sellers too (same rule as /shop?sort=best).
  const topProducts = products.filter(
    (p) => p.topSelling || p.top || p.badges?.includes('Best Selling')
  )
  const featured = products.filter((p) => p.featured)
  const organicItems = products.filter((p) => p.badges?.includes('Organic')).slice(0, 5)

  // "Just For You" is ranked on this device from the visitor's own product
  // views, searches and cart activity. A first-time visitor still gets real
  // best-sellers, so the row is never empty or made up.
  const recommendations = useMemo(() => getRecommendations(products, 10), [products])
  // Full ranked catalog behind "Just For You" so Load More can reveal more
  // picks while the first rows stay identical to `recommendations.items`.
  const recommendationPool = useMemo(() => {
    if (!recommendations.items.length) return recommendations.items
    const ranked = getRecommendations(products, products.length)
    const shown = new Set(recommendations.items.map((product) => String(product.id)))
    return [
      ...recommendations.items,
      ...ranked.items.filter((product) => !shown.has(String(product.id))),
    ]
  }, [products, recommendations])

  // Only the first product row is close enough to the top of the page to
  // benefit from eager images; later rows keep native lazy loading.
  const firstProductRowId = homeLayout.find(
    (section) => section.type === 'productRow' && section.enabled !== false
  )?.id

  // Real customer reviews replace the bundled demo testimonials. Only reviews
  // that actually describe the purchase are shown.
  const testimonials = [...reviews]
    .filter((review) => typeof review.comment === 'string' && review.comment.trim().length > 15)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, 8)

  const freeDeliveryThreshold = Number(settings.freeDeliveryThreshold || 0)
  const savedCta = settings.siteContent?.ctaSubtitle || ''
  const savedCtaBn = settings.siteContent?.ctaSubtitleBn || ''
  const claimsFreeDelivery = /free\s*delivery|ফ্রি\s*ডেলিভারি/i.test(
    `${savedCta} ${savedCtaBn}`
  )
  // Free-delivery copy is generated from the live threshold so it matches the
  // checkout rule exactly (৳2,000 or more ships free).
  const ctaSubtitle =
    claimsFreeDelivery && freeDeliveryThreshold > 0
      ? tx(
          `Free delivery on orders of ${formatTaka(freeDeliveryThreshold)} or more · Cash on delivery available`,
          `${formatTaka(freeDeliveryThreshold)} টাকা বা তার বেশি অর্ডারে ফ্রি ডেলিভারি · ক্যাশ অন ডেলিভারি আছে`
        )
      : tx(savedCta || 'Cash on delivery available', savedCtaBn || 'ক্যাশ অন ডেলিভারি আছে')

  const trustItems = [
    { icon: ShieldCheck, title: t('home.trustAuthentic'), text: t('home.trustAuthenticSub') },
    { icon: Truck, title: t('home.trustDelivery'), text: t('home.trustDeliverySub') },
    { icon: RotateCcw, title: t('home.trustReturn'), text: t('home.trustReturnSub') },
    { icon: Headphones, title: t('home.trustSupport'), text: t('home.trustSupportSub') },
  ]

  const getInitialRowLimit = (section) => {
    // "Just For You" is meant to be a fuller two-row block (10 items); the
    // saved limit of 5 predates that. A larger saved limit still wins.
    const savedLimit = Number(section.limit) || 0
    if (section.id === 'row_featured') return Math.max(savedLimit || 5, 10)
    if (section.filter === 'topSelling') return savedLimit || 4
    if (section.filter === 'flash') return savedLimit || 4
    return savedLimit || 5
  }

  // Full list each row can page through. Personalised picks come first for
  // "Just For You"; the generic filters below are only a fallback.
  const getProductRowPool = (section) => {
    if (section.id === 'row_featured' && recommendationPool.length > 0) {
      return recommendationPool
    }
    if (section.filter === 'topSelling') return topProducts
    if (section.filter === 'featured') return featured
    if (section.filter === 'category' && section.category) {
      return products.filter((p) => p.category === section.category)
    }
    if (section.filter === 'organic') return organicItems
    if (section.filter === 'flash') return flashProducts
    return products
  }

  const renderSection = (section) => {
    if (!section.enabled) return null
    switch (section.type) {
      case 'hero':
        return (
          <section key={section.id} className="container-gb pt-3 sm:pt-4">
            <div className={`grid gap-3 ${sideBanners.length ? 'lg:grid-cols-[1fr_300px]' : ''}`}>
              <HeroSlider />
              {sideBanners.length > 0 && (
                <div className="hidden grid-rows-2 gap-3 lg:grid">
                  {sideBanners.map((banner) => (
                    <Link
                      key={banner.id}
                      to={safeHref(banner.href)}
                      className="group relative overflow-hidden rounded-lg bg-cream"
                    >
                      <SafeImage
                        src={banner.image}
                        alt={banner.alt || 'Banner'}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>
        )
      case 'trust':
        return (
          <section key={section.id} className="container-gb mt-4">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-gray-100 bg-white p-3 shadow-card sm:grid-cols-4 sm:gap-4 sm:p-4">
              {trustItems.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-light text-brand sm:h-10 sm:w-10">
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-ink sm:text-[13px]">{title}</p>
                    <p className="line-clamp-1 text-[10px] text-ink-muted sm:text-[11px]">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )
      case 'categories':
        return (
          <section key={section.id} className="container-gb mt-8">
            <SectionHeading
              title={section.titleBn ? tx(section.title, section.titleBn) : section.title || t('home.featuredCategories')}
              subtitle={section.subtitleBn ? tx(section.subtitle, section.subtitleBn) : section.subtitle || t('home.featuredCategoriesSub')}
              href={section.href || '/shop'}
              linkLabel={sectionLinkLabel(section) || t('home.viewAllCategories')}
            />
            <div className="grid grid-cols-5 gap-2 sm:gap-3 lg:grid-cols-10">
              {categories.slice(0, 10).map((category) => (
                <Link
                  key={category.slug}
                  to={`/collections/${category.slug}`}
                  className="group flex flex-col items-center gap-2 text-center"
                >
                  <span className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-full border border-gray-100 bg-cream transition group-hover:border-brand group-hover:bg-brand-light">
                    {category.image ? (
                      <SafeImage
                        src={category.image}
                        alt={tx(category.name, category.name_bn)}
                        className="h-full w-full rounded-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <span className="text-lg font-bold text-brand">
                        {(category.name || '?').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <span className="line-clamp-2 text-[10.5px] font-semibold leading-4 text-ink transition group-hover:text-brand sm:text-xs">
                    {tx(category.name, category.name_bn)}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )
      case 'flash':
        return (
          <FlashSaleSection
            key={section.id}
            products={products}
            flashSale={settings.flashSale}
          />
        )
      case 'productRow': {
        const pool = getProductRowPool(section)
        const initialLimit = getInitialRowLimit(section)
        const canLoadMore =
          section.id === 'row_featured' || section.filter === 'topSelling'
        const shownCount = Number(visibleCounts[section.id]) || 0
        const limit = canLoadMore
          ? Math.min(pool.length, Math.max(initialLimit, shownCount))
          : initialLimit
        const items = pool.slice(0, limit)
        if (!items.length) return null
        const hasMore = canLoadMore && items.length < pool.length
        const loadMore = () => {
          setVisibleCounts((prev) => ({
            ...prev,
            [section.id]: Math.min(
              pool.length,
              Math.max(initialLimit, Number(prev[section.id]) || 0) + initialLimit
            ),
          }))
        }
        const savedSubtitle = section.subtitleBn
          ? tx(section.subtitle, section.subtitleBn)
          : section.subtitle || ''
        const subtitle =
          section.id === 'row_featured' && recommendations.personalized
            ? tx(
                'Picked from what you browsed and searched on this device',
                'এই ডিভাইসে আপনার দেখা ও খোঁজার ভিত্তিতে বাছাই করা'
              )
            : savedSubtitle
        return (
          <section key={section.id} className="container-gb mt-10">
            <SectionHeading
              title={section.titleBn ? tx(section.title, section.titleBn) : section.title || t('home.topSelling')}
              subtitle={subtitle}
              href={section.href || '/shop'}
              linkLabel={sectionLinkLabel(section)}
            />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
              {items.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  priority={section.id === firstProductRowId && index < 4}
                />
              ))}
            </div>
            {hasMore && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={loadMore}
                  className="btn-outline min-w-[150px]"
                >
                  {t('shop.loadMore')}
                  <ChevronDown size={16} />
                </button>
              </div>
            )}
          </section>
        )
      }
      case 'brands':
        if (!brandsList.length) return null
        return (
          <section key={section.id} className="container-gb mt-10">
            <SectionHeading title={t('home.ourBrands')} subtitle={t('home.ourBrandsSub')} href="/brands" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {(brandsList.length > 0 ? brandsList : []).map((brand) => (
                <Link
                  key={brand.slug}
                  to={`/brand/${brand.slug}`}
                  className="group flex h-16 items-center justify-center rounded border border-gray-200 bg-white px-3 transition hover:border-brand hover:shadow-sm sm:h-18"
                >
                  <SafeImage
                    src={brand.logo}
                    alt={brand.name}
                    className="max-h-[70%] max-w-full object-contain"
                  />
                </Link>
              ))}
            </div>
          </section>
        )
      case 'promo': {
        // The original `promo` section shares the banners/height from Site
        // Content. Any extra promo section added from Home Layout owns its own
        // banners and height, so changing one never changes the others.
        const sectionBanners =
          section.id === 'promo'
            ? promoBanners
            : (Array.isArray(section.banners) ? section.banners : []).filter(
                (banner) => banner?.image && !isDemoAsset(banner.image)
              )
        if (!sectionBanners.length) return null
        const sectionHeight =
          section.id === 'promo'
            ? promoHeight
            : Math.min(480, Math.max(120, Math.round(Number(section.height) || promoHeight)))
        // The original `promo` section reads the site-wide fit; extra promo
        // sections own their fit and fall back to the site-wide value.
        const promoFit = normalizePromoFit(
          section.id === 'promo' ? settings.siteContent?.promoFit : section.fit ?? settings.siteContent?.promoFit
        )
        const fixedHeight = promoFit !== 'auto'
        return (
          <section key={section.id} className="container-gb mt-10">
            <div
              className={`grid items-start gap-3 ${
                sectionBanners.length === 1 ? 'grid-cols-1' : 'md:grid-cols-2'
              }`}
            >
              {sectionBanners.map((banner) => (
                <Link
                  key={banner.id}
                  to={safeHref(banner.href)}
                  style={fixedHeight ? { height: `${sectionHeight}px` } : undefined}
                  className="group relative block overflow-hidden rounded-lg bg-cream"
                >
                  {promoFit === 'blur' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center opacity-70 blur-2xl"
                      style={{
                        backgroundImage: `url("${String(banner.image).replace(/"/g, '%22')}")`,
                      }}
                    />
                  )}
                  <SafeImage
                    src={banner.image}
                    alt={banner.alt || tx('Promotion banner', 'প্রমোশন ব্যানার')}
                    className={
                      promoFit === 'auto'
                        ? 'block h-auto w-full transition-transform duration-500 ease-out group-hover:scale-[1.04]'
                        : promoFit === 'cover'
                          ? 'h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]'
                          : 'relative h-full w-full object-contain transition-transform duration-500 ease-out group-hover:scale-[1.04]'
                    }
                  />
                </Link>
              ))}
            </div>
          </section>
        )
      }
      case 'testimonials':
        if (!testimonials.length) return null
        return (
          <section key={section.id} className="container-gb mt-10">
            <SectionHeading
              title={t('home.testimonials')}
              subtitle={t('home.testimonialsSub')}
            />
            <div className="no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
              {testimonials.map((review) => (
                <article
                  key={review.id}
                  className="w-[260px] shrink-0 snap-start rounded-lg border border-gray-100 bg-white p-4 shadow-card sm:w-[300px]"
                >
                  <div className="flex items-center justify-between">
                    <RatingStars value={review.rating} size={14} />
                    <Quote size={20} className="text-brand/20" />
                  </div>
                  <p className="mt-3 min-h-[76px] text-[13px] leading-6 text-ink-muted">
                    “{review.comment}”
                  </p>
                  <div className="mt-3 flex items-center gap-2.5 border-t border-gray-100 pt-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-light text-xs font-bold text-brand">
                      {(review.userName || '?').charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-ink">
                        {review.userName || tx('Customer', 'ক্রেতা')}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {tx('Verified buyer', 'যাচাইকৃত ক্রেতা')}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )
      case 'cta':
        return (
          <section key={section.id} className="container-gb mt-10">
            <div className="flex flex-col items-center justify-between gap-4 rounded-lg bg-ink px-5 py-6 text-center sm:flex-row sm:text-left">
              <div>
                <h3 className="text-lg font-bold text-white sm:text-xl">
                  {tx(
                    settings.siteContent?.ctaTitle || 'Everything for your home, in one place',
                    settings.siteContent?.ctaTitleBn || 'ঘরের প্রয়োজনীয় সবকিছু, এক জায়গায়'
                  )}
                </h3>
                <p className="mt-1 text-xs text-white/60 sm:text-sm">{ctaSubtitle}</p>
              </div>
              <Link to={settings.siteContent?.ctaHref || '/shop'} className="btn-primary shrink-0">
                {tx(
                  settings.siteContent?.ctaButton ?? t('home.heroCta'),
                  settings.siteContent?.ctaButtonBn ?? 'এখনই কিনুন'
                )}
                <ArrowRight size={16} />
              </Link>
            </div>
          </section>
        )
      default:
        return null
    }
  }

  return (
    <div className="pb-2">
      {homeLayout.length > 0 ? homeLayout.map((section) => renderSection(section)) : (
        <>
          {/* Fallback if layout missing */}
          <section className="container-gb pt-3 sm:pt-4">
            <div className={`grid gap-3 ${sideBanners.length ? 'lg:grid-cols-[1fr_300px]' : ''}`}>
              <HeroSlider />
              {sideBanners.length > 0 && (
                <div className="hidden grid-rows-2 gap-3 lg:grid">
                  {sideBanners.map((banner) => (
                    <Link key={banner.id} to={safeHref(banner.href)} className="group relative overflow-hidden rounded-lg bg-cream">
                      <SafeImage src={banner.image} alt={banner.alt || 'Banner'} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default Home
