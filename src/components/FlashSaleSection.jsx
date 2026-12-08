import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Timer } from 'lucide-react'
import ProductCard from './ProductCard'
import { useLanguage } from '../i18n/LanguageContext'
import {
  getFlashSaleProducts,
  getFlashSaleRemaining,
  getFlashSaleStatus,
} from '../utils/flashSale'

const two = (value, lang) => {
  const text = String(value).padStart(2, '0')
  if (lang !== 'bn') return text
  const bengali = '০১২৩৪৫৬৭৮৯'
  return text.replace(/[0-9]/g, (digit) => bengali[Number(digit)])
}

// Ticks once a second only while the sale is enabled. The section disappears on
// its own when the end time passes, even if the tab stays open.
const useFlashClock = (enabled) => {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [enabled])

  return now
}

const FlashSaleSection = ({ products, flashSale }) => {
  const { lang, t, tx } = useLanguage()
  const now = useFlashClock(Boolean(flashSale?.enabled))
  const status = getFlashSaleStatus(flashSale, now)
  const items = getFlashSaleProducts(products, flashSale, now)

  if (status !== 'active' || items.length === 0) return null

  const remaining = getFlashSaleRemaining(flashSale, now)
  // The home strip shows the first 10 products (two rows of five on desktop).
  // The full list — including everything after these 10 — is on /offer-zone.
  const visibleItems = items.slice(0, 10)
  const totalSeconds = remaining == null ? null : Math.floor(remaining / 1000)
  const days = totalSeconds == null ? 0 : Math.floor(totalSeconds / 86400)
  const hours = totalSeconds == null ? 0 : Math.floor((totalSeconds % 86400) / 3600)
  const minutes = totalSeconds == null ? 0 : Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds == null ? 0 : totalSeconds % 60

  const units =
    totalSeconds == null
      ? []
      : [
          { key: 'days', value: days, label: tx('Days', 'দিন') },
          { key: 'hours', value: hours, label: tx('Hours', 'ঘণ্টা') },
          { key: 'minutes', value: minutes, label: tx('Minutes', 'মিনিট') },
          { key: 'seconds', value: seconds, label: tx('Seconds', 'সেকেন্ড') },
        ]

  return (
    <section className="container-gb mt-9">
      <div className="rounded-lg bg-gradient-to-r from-brand-light via-[#FFF9F2] to-white p-3 ring-1 ring-brand/15 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white">
              <Timer size={20} />
            </span>
            <div>
              <h2 className="text-lg font-bold text-ink sm:text-xl">
                {tx(flashSale.title || 'Flash Sale', flashSale.titleBn || 'ফ্ল্যাশ সেল')}
              </h2>
              <p className="text-[11px] text-ink-muted sm:text-xs">
                {tx(
                  flashSale.subtitle || t('home.flashSaleSub'),
                  flashSale.subtitleBn || t('home.flashSaleSub')
                )}
              </p>
            </div>
          </div>

          {units.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-ink-muted">
                {tx('Ends in', 'শেষ হচ্ছে')}
              </span>
              <div className="flex items-center gap-1.5">
                {units.map((unit) => (
                  <div
                    key={unit.key}
                    className="min-w-[42px] rounded-md bg-white px-2 py-1 text-center ring-1 ring-brand/10"
                  >
                    <p className="text-sm font-bold leading-5 text-brand">
                      {two(unit.value, lang)}
                    </p>
                    <p className="text-[9px] font-medium uppercase tracking-wide text-ink-muted">
                      {unit.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visibleItems.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        <Link
          to="/offer-zone"
          className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-brand hover:text-brand-dark"
        >
          {t('home.dealCta')} <ArrowRight size={14} />
        </Link>
      </div>
    </section>
  )
}

export default FlashSaleSection
