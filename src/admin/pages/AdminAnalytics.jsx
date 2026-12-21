import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ExternalLink,
  Eye,
  Globe2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react'
import { useProducts } from '../../context/ProductsContext'
import { fetchTrafficAnalytics } from '../../services/traffic'
import { getProductSource } from '../../utils/source'
import { useAdminLang } from '../i18n/AdminLanguage'
import {
  ADMIN_BTN_SECONDARY,
  ADMIN_TABLE_HEAD_ROW,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminStatCard,
} from '../../components/admin/AdminUI'

const RANGES = [
  { key: 'today', label: 'আজ', en: 'Today' },
  { key: '7d', label: 'গত ৭ দিন', en: 'Last 7 days' },
  { key: '30d', label: 'গত ৩০ দিন', en: 'Last 30 days' },
  { key: 'all', label: 'সর্বকালীন', en: 'All time' },
]

// Every key the traffic service can store, with a Bengali label and the
// platform's own brand colour for the bar.
const SOURCE_META = {
  facebook: { label: 'ফেসবুক', color: '#1877F2' },
  instagram: { label: 'ইনস্টাগ্রাম', color: '#E1306C' },
  whatsapp: { label: 'হোয়াটসঅ্যাপ', color: '#25D366' },
  messenger: { label: 'মেসেঞ্জার', color: '#0084FF' },
  x: { label: 'এক্স (টুইটার)', color: '#111827' },
  google: { label: 'গুগল', color: '#4285F4' },
  youtube: { label: 'ইউটিউব', color: '#FF0000' },
  tiktok: { label: 'টিকটক', color: '#111827' },
  linkedin: { label: 'লিংকডইন', color: '#0A66C2' },
  telegram: { label: 'টেলিগ্রাম', color: '#229ED9' },
  bing: { label: 'বিং', color: '#00809D' },
  yahoo: { label: 'ইয়াহু', color: '#6001D2' },
  pinterest: { label: 'পিন্টারেস্ট', color: '#E60023' },
  snapchat: { label: 'স্ন্যাপচ্যাট', color: '#E3C400' },
  reddit: { label: 'রেডডিট', color: '#FF4500' },
  direct: { label: 'সরাসরি (লিংক/টাইপ)', color: '#6B7280' },
  other: { label: 'অন্যান্য সাইট', color: '#9CA3AF' },
  unknown: { label: 'অজানা (পুরোনো ডেটা)', color: '#D1D5DB' },
}

const sourceMeta = (key) => SOURCE_META[key] || SOURCE_META.other

const COUNTRY_NAMES = {
  BD: 'বাংলাদেশ',
  IN: 'ভারত',
  PK: 'পাকিস্তান',
  US: 'যুক্তরাষ্ট্র',
  GB: 'যুক্তরাজ্য',
  AE: 'সংযুক্ত আরব আমিরাত',
  SA: 'সৌদি আরব',
  MY: 'মালয়েশিয়া',
  SG: 'সিঙ্গাপুর',
  CA: 'কানাডা',
  AU: 'অস্ট্রেলিয়া',
  DE: 'জার্মানি',
  FR: 'ফ্রান্স',
  IT: 'ইতালি',
  ES: 'স্পেন',
  NL: 'নেদারল্যান্ডস',
  QA: 'কাতার',
  KW: 'কুয়েত',
  OM: 'ওমান',
  BH: 'বাহরাইন',
  JP: 'জাপান',
  KR: 'দক্ষিণ কোরিয়া',
  CN: 'চীন',
  TH: 'থাইল্যান্ড',
  NP: 'নেপাল',
  LK: 'শ্রীলঙ্কা',
  PH: 'ফিলিপাইন',
  ID: 'ইন্দোনেশিয়া',
  TR: 'তুরস্ক',
  EG: 'মিশর',
  ZA: 'দক্ষিণ আফ্রিকা',
  BR: 'ব্রাজিল',
  RU: 'রাশিয়া',
  SE: 'সুইডেন',
  CH: 'সুইজারল্যান্ড',
  IE: 'আয়ারল্যান্ড',
  NZ: 'নিউজিল্যান্ড',
}

const countryName = (code, lang = 'bn') => {
  const key = String(code || '').toUpperCase()
  if (!key) return lang === 'en' ? 'Unknown' : 'অজানা'
  if (lang !== 'en' && COUNTRY_NAMES[key]) return COUNTRY_NAMES[key]
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') return key
    const display = new Intl.DisplayNames([lang === 'en' ? 'en' : 'bn'], { type: 'region' })
    return display?.format?.(key) || key
  } catch {
    return lang === 'en' ? key : COUNTRY_NAMES[key] || key
  }
}

const flagEmoji = (code) => {
  if (!/^[A-Z]{2}$/.test(String(code || ''))) return '🌐'
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)))
}

const bnNumber = (value) => {
  const number = Number(value) || 0
  return number.toLocaleString('en-US')
}

const dayLabel = (dateKey, short = false, isEn = false) => {
  const date = new Date(`${dateKey}T00:00:00`)
  if (Number.isNaN(date.getTime())) return dateKey
  return date.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
    day: '2-digit',
    month: short ? 'numeric' : 'short',
  })
}

const ProductThumb = ({ product }) => {
  const src = product?.images?.[0] || product?.image || ''
  if (!src) {
    return (
      <div className="h-11 w-11 shrink-0 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center">
        <Package size={18} className="text-gray-400" />
      </div>
    )
  }
  return (
    <img
      src={src}
      alt={product?.name || ''}
      loading="lazy"
      className="h-11 w-11 shrink-0 rounded-lg border border-gray-200 object-cover"
    />
  )
}

const AdminAnalytics = () => {
  const { lang, t } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)
  const { products } = useProducts()
  const [range, setRange] = useState('7d')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(
    async (force = false) => {
      setLoading(true)
      try {
        const next = await fetchTrafficAnalytics({ range, force })
        setData(next)
        setError(next?.error?.message || '')
      } catch (loadError) {
        setError(loadError?.message || 'ট্রাফিক ডেটা আনা যায়নি')
      } finally {
        setLoading(false)
      }
    },
    [range]
  )

  useEffect(() => {
    load(false)
  }, [load])

  const productById = useMemo(() => {
    const map = new Map()
    ;(products || []).forEach((product) => {
      if (product && product.id != null) map.set(String(product.id), product)
    })
    return map
  }, [products])

  const topProducts = (data?.topProducts || []).map((entry) => ({
    ...entry,
    product: productById.get(String(entry.id)) || null,
  }))

  const daily = data?.daily || []
  const maxDaily = Math.max(1, ...daily.map((day) => day.views))
  const hasTraffic = Boolean(data && (data.siteViews > 0 || data.productViews > 0))
  const sources = data?.sources || []
  const locations = data?.locations || []
  const totalSourceViews = sources.reduce((sum, entry) => sum + entry.views, 0)
  const sourceText =
    data?.source === 'cloud'
      ? tx('লাইভ ডেটা — সব ভিজিটর মিলিয়ে', 'Live data — all visitors combined')
      : tx('লোকাল ডেটা — শুধু এই ব্রাউজার থেকে', 'Local data — this browser only')

  return (
    <div>
      <AdminPageHeader
        icon={Activity}
        title={tx('ট্রাফিক ও ভিজিটর', 'Traffic & Visitors')}
        description={tx(
          'কোন সাইট থেকে ভিজিটর আসছে, কোন দেশ/শহর থেকে, আর কোন পণ্য কতবার দেখা হচ্ছে — অ্যানোনিমাস ডিভাইস কাউন্টার থেকে। কোনো নাম, ফোন, IP বা ঠিকানা সংরক্ষণ করা হয় না।',
          'See which site visitors come from, which country or city, and which products are viewed how many times — from an anonymous device counter. No name, phone, IP or address is stored.'
        )}
        actions={
          <>
            <div
              role="group"
              aria-label={tx('সময়কাল', 'Date range')}
              className="inline-flex rounded-lg border border-gray-200 bg-white p-1"
            >
              {RANGES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setRange(item.key)}
                  aria-pressed={range === item.key}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    range === item.key
                      ? 'bg-[#EF4A23] text-white shadow-sm'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {isEn ? item.en : item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => load(true)}
              disabled={loading}
              className={ADMIN_BTN_SECONDARY}
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              {tx('রিফ্রেশ', 'Refresh')}
            </button>
          </>
        }
      />

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            {tx(
              'ক্লাউড ট্রাফিক পড়া যায়নি, তাই শুধু এই ডিভাইসের ডেটা দেখানো হচ্ছে।',
              'Cloud traffic could not be read, so only this device’s data is shown.'
            )}
            <span className="ml-1 text-amber-700/80" title={error}>
              {tx('(বিস্তারিত)', '(details)')}
            </span>
          </p>
        </div>
      )}

      {data?.capped && (
        <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          {tx(
            'এই সময়ে অনেক ভিজিট আছে; সর্বশেষ ১২,০০০টি ইভেন্ট থেকে হিসাব করা হয়েছে। ছোট রেঞ্জ বেছে নিলে সম্পূর্ণ সংখ্যা দেখা যাবে।',
            'There are many visits in this period; the numbers are calculated from the latest 12,000 events. Choose a shorter range to see the complete count.'
          )}
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          icon={Activity}
          tone="blue"
          label={tx('মোট পেজ ভিজিট', 'Total Page Views')}
          value={bnNumber(data?.siteViews || 0)}
          hint={sourceText}
        />
        <AdminStatCard
          icon={Users}
          tone="purple"
          label={tx('ইউনিক ভিজিটর', 'Unique Visitors')}
          value={bnNumber(data?.siteVisitors || 0)}
          hint={tx('প্রতি ডিভাইসে দিনে একবার', 'Once per device per day')}
        />
        <AdminStatCard
          icon={Eye}
          tone="green"
          label={tx('পণ্য দেখা', 'Product Views')}
          value={bnNumber(data?.productViews || 0)}
          hint={tx('সব পণ্য মিলিয়ে', 'All products combined')}
        />
        <AdminStatCard
          icon={TrendingUp}
          tone="brand"
          label={tx('দেখা হয়েছে এমন পণ্য', 'Products Viewed')}
          value={bnNumber(data?.productsViewed || 0)}
          hint={tx('আলাদা আলাদা পণ্য', 'Distinct products')}
        />
      </div>

      <AdminPanel className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {tx('দৈনিক ভিজিট', 'Daily Visits')}
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {data?.range === 'today'
                ? tx('আজকের পেজ ভিজিট (বারের উচ্চতা = ভিজিট সংখ্যা)', 'Today’s page views (bar height = visit count)')
                : data?.range === 'all'
                  ? tx('সর্বশেষ ১৪ দিনের পেজ ভিজিট; উপরের মোট সংখ্যা সর্বকালের', 'Page views for the last 14 days; the total above is all-time')
                  : tx('প্রতিদিনের পেজ ভিজিট; নিচে তারিখ', 'Page views per day; dates below')}
            </p>
          </div>
          <p className="text-xs text-gray-400">
            {data?.generatedAt
              ? `${tx('হালনাগাদ:', 'Updated:')} ${new Date(data.generatedAt).toLocaleString(
                  isEn ? 'en-GB' : 'bn-BD'
                )}`
              : ''}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          {loading && !data ? (
            <div className="flex items-center justify-center py-12 text-sm text-gray-500">
              <Loader2 size={18} className="mr-2 animate-spin" /> {tx('ডেটা আসছে…', 'Loading data…')}
            </div>
          ) : hasTraffic ? (
            <div>
              <div className="flex h-48 items-end gap-1.5">
                {daily.map((day) => {
                  const height = Math.max(2, Math.round((day.views / maxDaily) * 100))
                  const label = `${dayLabel(day.date, false, isEn)} — ${bnNumber(
                    day.views
                  )} ${tx('ভিজিট', 'visits')}, ${bnNumber(day.visitors)} ${tx('ইউনিক', 'unique')}`
                  return (
                    <div
                      key={day.date}
                      tabIndex={0}
                      role="img"
                      aria-label={label}
                      title={label}
                      className="group flex h-full flex-1 flex-col justify-end rounded-t focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4A23]/40"
                    >
                      <span
                        className={`mb-1 text-center text-[10px] font-medium text-gray-600 ${
                          daily.length <= 14
                            ? 'block'
                            : 'hidden group-hover:block group-focus:block'
                        }`}
                      >
                        {bnNumber(day.views)}
                      </span>
                      <div
                        className={`w-full rounded-t transition ${
                          day.views > 0
                            ? 'bg-[#EF4A23] group-hover:bg-[#d63a16]'
                            : 'bg-gray-200'
                        }`}
                        style={{ height: `${day.views > 0 ? height : 2}%` }}
                      />
                    </div>
                  )
                })}
              </div>
              <div className="mt-2 flex gap-1.5" aria-hidden="true">
                {daily.map((day, index) => (
                  <span
                    key={`${day.date}-label`}
                    className="flex-1 text-center text-[9px] text-gray-400"
                  >
                    {daily.length <= 14 || index % 5 === 0 || index === daily.length - 1
                      ? dayLabel(day.date, true, isEn)
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <AdminEmptyState
              icon={Activity}
              title={tx('এই সময়ে এখনো কোনো ভিজিট রেকর্ড হয়নি', 'No visits recorded in this period yet')}
              description={tx(
                'স্টোরফ্রন্টে কেউ ঢুকলে বা কোনো পণ্য খুললে এখানে আসল সংখ্যা দেখা যাবে। কোনো নম্বর নিজে থেকে বানানো হয় না।',
                'Once someone visits the storefront or opens a product, real numbers will appear here. No number is invented.'
              )}
            />
          )}
        </div>
      </AdminPanel>

      <AdminPanel className="mb-6 overflow-hidden">
        <div className="border-b border-gray-100 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Globe2 size={19} className="text-[#EF4A23]" />
            <h2 className="text-lg font-semibold text-gray-900">
              {tx('ট্রাফিক সোর্স', 'Traffic Sources')}
            </h2>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {tx(
              'কোন সাইট বা অ্যাপ থেকে ভিজিটর এসেছে — রেফারার, UTM ট্যাগ ও ইন-অ্যাপ ব্রাউজার থেকে শনাক্ত করা হয়।',
              'Which site or app sent the visitor — detected from the referrer, UTM tags and in-app browsers.'
            )}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          {sources.length === 0 ? (
            <AdminEmptyState
              icon={Globe2}
              title={
                loading
                  ? tx('ডেটা আসছে…', 'Loading data…')
                  : tx('এই সময়ে সোর্সের কোনো তথ্য নেই', 'No source data in this period')
              }
              description={tx(
                'নতুন ভিজিট থেকে সোর্স যোগ হবে। পুরোনো ভিজিটগুলো সোর্স ছাড়া রেকর্ড হয়েছিল, তাই সেগুলো “অজানা” হিসেবে দেখাবে।',
                'New visits will add sources. Older visits were recorded without a source, so they show as “unknown”.'
              )}
            />
          ) : (
            <div className="space-y-4">
              {sources.map((entry) => {
                const meta = sourceMeta(entry.key)
                const percent = totalSourceViews
                  ? Math.round((entry.views / totalSourceViews) * 100)
                  : 0
                return (
                  <div key={entry.key}>
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2 font-medium text-gray-800">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {t(meta.label)}
                      </span>
                      <span
                        className="text-xs text-gray-500"
                        data-no-i18n
                      >
                        {`${bnNumber(entry.views)} ${tx('ভিজিট', 'visits')} · ${bnNumber(
                          entry.visitors
                        )} ${tx('ইউনিক', 'unique')} · ${percent}%`}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${percent}%`, backgroundColor: meta.color }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </AdminPanel>

      <AdminPanel className="mb-6 overflow-hidden">
        <div className="border-b border-gray-100 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <MapPin size={19} className="text-emerald-600" />
            <h2 className="text-lg font-semibold text-gray-900">
              {tx('লোকেশন', 'Locations')}
            </h2>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {tx(
              'দেশ ও শহর অনুযায়ী ভিজিট — CDN-এর IP-ভিত্তিক আনুমানিক লোকেশন, কোনো IP সংরক্ষণ করা হয় না।',
              'Visits by country and city — approximate location from the CDN’s IP headers; no IP is stored.'
            )}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          {locations.length === 0 ? (
            <AdminEmptyState
              icon={MapPin}
              title={
                loading
                  ? tx('ডেটা আসছে…', 'Loading data…')
                  : tx('এই সময়ে লোকেশনের কোনো তথ্য নেই', 'No location data in this period')
              }
              description={tx(
                'নতুন ভিজিট থেকে দেশ ও শহর যোগ হবে। লোকালহোস্টে লোকেশন পাওয়া যায় না, তাই সেখানে শুধু সোর্স দেখা যাবে।',
                'Country and city will be added from new visits. Location is not available on localhost, so only sources are shown there.'
              )}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead>
                  <tr className={`${ADMIN_TABLE_HEAD_ROW} border-b border-gray-100`}>
                    <th className="px-3 py-2.5">{tx('দেশ', 'Country')}</th>
                    <th className="px-3 py-2.5">{tx('শহর', 'City')}</th>
                    <th className="px-3 py-2.5 text-right">{tx('ভিজিট', 'Views')}</th>
                    <th className="px-3 py-2.5 text-right">{tx('ইউনিক', 'Unique')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {locations.map((entry) => (
                    <tr key={entry.key} className="hover:bg-orange-50/30">
                      <td className="px-3 py-3">
                        <span className="mr-2" aria-hidden="true">
                          {flagEmoji(entry.country)}
                        </span>
                        <span className="font-medium text-gray-900">
                          {countryName(entry.country, lang)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-gray-600" data-no-i18n>
                        {entry.city || '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-gray-900">
                        {bnNumber(entry.views)}
                      </td>
                      <td className="px-3 py-3 text-right text-gray-600">
                        {bnNumber(entry.visitors)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AdminPanel>

      <AdminPanel className="overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {tx('সর্বাধিক দেখা পণ্য', 'Most Viewed Products')}
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {tx(
                'ভিজিট সংখ্যা অনুযায়ী সাজানো; সাপ্লায়ার লিংক শুধু এখানেই দেখা যায়।',
                'Sorted by view count; supplier links are shown only here.'
              )}
            </p>
          </div>
          <Link
            to="/admin/products"
            className="text-xs font-medium text-[#EF4A23] hover:underline"
          >
            {tx('সব পণ্য দেখুন →', 'View all products →')}
          </Link>
        </div>
        <div className="p-4 sm:p-5">
          {topProducts.length === 0 ? (
            <AdminEmptyState
              icon={Package}
              title={
                loading
                  ? tx('ডেটা আসছে…', 'Loading data…')
                  : tx('কোনো পণ্য দেখার তথ্য এখনো নেই', 'No product view data yet')
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className={`${ADMIN_TABLE_HEAD_ROW} border-b border-gray-100`}>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">{tx('পণ্য', 'Product')}</th>
                    <th className="px-3 py-2.5 text-right">{tx('ভিজিট', 'Views')}</th>
                    <th className="px-3 py-2.5 text-right">{tx('ইউনিক', 'Unique')}</th>
                    <th className="px-3 py-2.5">{tx('সোর্স', 'Source')}</th>
                    <th className="px-3 py-2.5">{tx('অ্যাকশন', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {topProducts.map((entry, index) => {
                    const product = entry.product
                    const source = product ? getProductSource(product) : null
                    return (
                      <tr key={entry.id} className="hover:bg-orange-50/30">
                        <td className="px-3 py-3 text-xs font-bold text-gray-400">
                          {index + 1}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <ProductThumb product={product} />
                            <div className="min-w-0">
                              {product?.slug ? (
                                <Link
                                  to={`/products/${product.slug}`}
                                  className="line-clamp-2 font-medium text-gray-900 hover:text-[#EF4A23]"
                                  title={product.name}
                                  data-no-i18n
                                >
                                  {product.name}
                                </Link>
                              ) : (
                                <p className="font-medium text-gray-900" data-no-i18n>
                                  {product?.name || tx(`পণ্য #${entry.id}`, `Product #${entry.id}`)}
                                </p>
                              )}
                              {product ? (
                                <p className="mt-0.5 text-xs text-gray-500" data-no-i18n>
                                  {tx('স্টক:', 'Stock:')} {bnNumber(product.stock)} ·{' '}
                                  {tx('দাম:', 'Price:')} ৳{bnNumber(product.price)}
                                </p>
                              ) : (
                                <p className="mt-0.5 text-xs text-amber-600">
                                  {tx('পণ্যটি ক্যাটালগে পাওয়া যায়নি', 'Product not found in catalog')}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-gray-900">
                          {bnNumber(entry.views)}
                        </td>
                        <td className="px-3 py-3 text-right text-gray-600">
                          {bnNumber(entry.visitors)}
                        </td>
                        <td className="px-3 py-3">
                          {source ? (
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noreferrer"
                              title={source.url}
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                            >
                              {source.site}
                              <ExternalLink size={11} />
                            </a>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {product ? (
                            <Link
                              to={`/admin/products/edit/${product.id}`}
                              className="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
                            >
                              {tx('এডিট', 'Edit')}
                            </Link>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </AdminPanel>

      <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-4 text-xs leading-relaxed text-gray-500">
        <p className="font-semibold text-gray-700">
          {tx('কীভাবে হিসাব হয়', 'How the numbers are calculated')}
        </p>
        <p className="mt-1">
          {tx(
            'প্রতিটি ভিজিট একটি অ্যানোনিমাস ডিভাইস আইডি দিয়ে গণনা করা হয়। একই ডিভাইস একই দিনে একবারই “ইউনিক ভিজিটর” হিসেবে গোনা হয়। সোর্স আসে রেফারার, UTM ট্যাগ ও ইন-অ্যাপ ব্রাউজার থেকে; লোকেশন আসে হোস্টিং CDN-এর IP-ভিত্তিক দেশ/শহর হেডার থেকে — IP কোথাও সংরক্ষণ করা হয় না। প্রোডাকশনে ডেটা Supabase-এ জমা থাকে; লোকালহোস্টে শুধু এই ব্রাউজারে জমা হয় যাতে পরীক্ষার ভিজিট আসল সংখ্যা নষ্ট না করে। Google Analytics-এর পাশাপাশি এটি প্রথম-পক্ষের কাউন্টার।',
            'Each visit is counted with an anonymous device ID. The same device counts once per day as a “unique visitor”. Sources come from the referrer, UTM tags and in-app browsers; location comes from the hosting CDN’s IP-based country/city headers — the IP is never stored. In production the data is stored in Supabase; on localhost it is stored only in this browser so test visits do not distort real numbers. Alongside Google Analytics, this is a first-party counter.'
          )}
        </p>
      </div>
    </div>
  )
}

export default AdminAnalytics
