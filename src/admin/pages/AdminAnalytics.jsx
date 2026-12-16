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

const RANGES = [
  { key: 'today', label: 'আজ' },
  { key: '7d', label: 'গত ৭ দিন' },
  { key: '30d', label: 'গত ৩০ দিন' },
  { key: 'all', label: 'সর্বকালীন' },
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
  if (!key) return 'অজানা'
  if (COUNTRY_NAMES[key]) return COUNTRY_NAMES[key]
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') return key
    const display = new Intl.DisplayNames([lang === 'en' ? 'en' : 'bn'], { type: 'region' })
    return display?.format?.(key) || key
  } catch {
    return key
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

const dayLabel = (dateKey, short = false) => {
  const date = new Date(`${dateKey}T00:00:00`)
  if (Number.isNaN(date.getTime())) return dateKey
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: short ? 'numeric' : 'short',
  })
}

const StatCard = ({ label, value, hint, icon, tone }) => (
  <div className="bg-white rounded-lg shadow p-6">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-gray-500 text-sm">{label}</p>
        <p className={`text-2xl font-bold ${tone}`}>{bnNumber(value)}</p>
        {hint && <p className="mt-1 text-[11px] text-gray-400">{hint}</p>}
      </div>
      <div className={`shrink-0 ${tone}`}>{icon}</div>
    </div>
  </div>
)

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
  const { lang } = useAdminLang()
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
      ? 'লাইভ ডেটা — সব ভিজিটর মিলিয়ে'
      : 'লোকাল ডেটা — শুধু এই ব্রাউজার থেকে'

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">ট্রাফিক ও ভিজিটর</h1>
          <p className="mt-1 text-sm text-gray-500">
            কোন সাইট থেকে ভিজিটর আসছে, কোন দেশ/শহর থেকে, আর কোন পণ্য কতবার দেখা হচ্ছে —
            অ্যানোনিমাস ডিভাইস কাউন্টার থেকে। কোনো নাম, ফোন, IP বা ঠিকানা সংরক্ষণ করা হয় না।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1">
            {RANGES.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setRange(item.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  range === item.key
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => load(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            রিফ্রেশ
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            ক্লাউড ট্রাফিক পড়া যায়নি, তাই শুধু এই ডিভাইসের ডেটা দেখানো হচ্ছে।
            <span className="ml-1 text-amber-700/80">({error})</span>
          </p>
        </div>
      )}

      {data?.capped && (
        <div className="mb-5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          এই সময়ে অনেক ভিজিট আছে; সর্বশেষ ১২,০০০টি ইভেন্ট থেকে হিসাব করা হয়েছে। ছোট রেঞ্জ বেছে নিলে
          সম্পূর্ণ সংখ্যা দেখা যাবে।
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="মোট পেজ ভিজিট"
          value={data?.siteViews || 0}
          hint={sourceText}
          tone="text-blue-600"
          icon={<Activity size={32} />}
        />
        <StatCard
          label="ইউনিক ভিজিটর"
          value={data?.siteVisitors || 0}
          hint="প্রতি ডিভাইসে দিনে একবার"
          tone="text-purple-600"
          icon={<Users size={32} />}
        />
        <StatCard
          label="পণ্য দেখা"
          value={data?.productViews || 0}
          hint="সব পণ্য মিলিয়ে"
          tone="text-emerald-600"
          icon={<Eye size={32} />}
        />
        <StatCard
          label="দেখা হয়েছে এমন পণ্য"
          value={data?.productsViewed || 0}
          hint="আলাদা আলাদা পণ্য"
          tone="text-orange-600"
          icon={<TrendingUp size={32} />}
        />
      </div>

      <div className="mb-6 rounded-lg bg-white shadow">
        <div className="flex flex-col gap-1 border-b p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-gray-900">দৈনিক ভিজিট</h2>
            <p className="text-xs text-gray-500">
              {data?.range === 'today'
                ? 'আজকের পেজ ভিজিট (বারের উচ্চতা = ভিজিট সংখ্যা)'
                : data?.range === 'all'
                  ? 'সর্বশেষ ১৪ দিনের পেজ ভিজিট; উপরের মোট সংখ্যা সর্বকালের'
                  : 'প্রতিদিনের পেজ ভিজিট; নিচে তারিখ'}
            </p>
          </div>
          <p className="text-xs text-gray-400">
            {data?.generatedAt
              ? `হালনাগাদ: ${new Date(data.generatedAt).toLocaleString('en-GB')}`
              : ''}
          </p>
        </div>
        <div className="p-6">
          {loading && !data ? (
            <div className="flex items-center justify-center py-12 text-sm text-gray-500">
              <Loader2 size={18} className="mr-2 animate-spin" /> ডেটা আসছে…
            </div>
          ) : hasTraffic ? (
            <div>
              <div className="flex h-44 items-end gap-1.5">
                {daily.map((day) => {
                  const height = Math.max(2, Math.round((day.views / maxDaily) * 100))
                  return (
                    <div
                      key={day.date}
                      className="group flex h-full flex-1 flex-col justify-end"
                      title={`${dayLabel(day.date)} — ${bnNumber(day.views)} ভিজিট, ${bnNumber(
                        day.visitors
                      )} ইউনিক`}
                    >
                      <span className="mb-1 hidden text-center text-[10px] font-medium text-gray-600 group-hover:block">
                        {bnNumber(day.views)}
                      </span>
                      <div
                        className={`w-full rounded-t ${
                          day.views > 0 ? 'bg-blue-500 group-hover:bg-blue-600' : 'bg-gray-200'
                        }`}
                        style={{ height: `${day.views > 0 ? height : 2}%` }}
                      />
                    </div>
                  )
                })}
              </div>
              <div className="mt-2 flex gap-1.5">
                {daily.map((day, index) => (
                  <span
                    key={`${day.date}-label`}
                    className="flex-1 text-center text-[9px] text-gray-400"
                  >
                    {daily.length <= 14 || index % 5 === 0 || index === daily.length - 1
                      ? dayLabel(day.date, true)
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center">
              <Activity size={36} className="mx-auto text-gray-300" />
              <p className="mt-3 text-sm font-medium text-gray-700">
                এই সময়ে এখনো কোনো ভিজিট রেকর্ড হয়নি
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-gray-500">
                স্টোরফ্রন্টে কেউ ঢুকলে বা কোনো পণ্য খুললে এখানে আসল সংখ্যা দেখা যাবে। কোনো নম্বর
                নিজে থেকে বানানো হয় না।
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mb-6 rounded-lg bg-white shadow">
        <div className="border-b p-6">
          <div className="flex items-center gap-2">
            <Globe2 size={20} className="text-blue-600" />
            <h2 className="text-xl font-bold text-gray-900">ট্রাফিক সোর্স</h2>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            কোন সাইট বা অ্যাপ থেকে ভিজিটর এসেছে — রেফারার, UTM ট্যাগ ও ইন-অ্যাপ ব্রাউজার থেকে শনাক্ত
            করা হয়।
          </p>
        </div>
        <div className="p-6">
          {sources.length === 0 ? (
            <div className="py-8 text-center">
              <Globe2 size={32} className="mx-auto text-gray-300" />
              <p className="mt-3 text-sm font-medium text-gray-700">
                {loading ? 'ডেটা আসছে…' : 'এই সময়ে সোর্সের কোনো তথ্য নেই'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-gray-500">
                নতুন ভিজিট থেকে সোর্স যোগ হবে। পুরোনো ভিজিটগুলো সোর্স ছাড়া রেকর্ড হয়েছিল, তাই সেগুলো
                “অজানা” হিসেবে দেখাবে।
              </p>
            </div>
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
                        {meta.label}
                      </span>
                      <span className="text-xs text-gray-500">
                        {`${bnNumber(entry.views)} ভিজিট · ${bnNumber(entry.visitors)} ইউনিক · ${percent}%`}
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
      </div>

      <div className="mb-6 rounded-lg bg-white shadow">
        <div className="border-b p-6">
          <div className="flex items-center gap-2">
            <MapPin size={20} className="text-emerald-600" />
            <h2 className="text-xl font-bold text-gray-900">লোকেশন</h2>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            দেশ ও শহর অনুযায়ী ভিজিট — CDN-এর IP-ভিত্তিক আনুমানিক লোকেশন, কোনো IP সংরক্ষণ করা হয় না।
          </p>
        </div>
        <div className="p-6">
          {locations.length === 0 ? (
            <div className="py-8 text-center">
              <MapPin size={32} className="mx-auto text-gray-300" />
              <p className="mt-3 text-sm font-medium text-gray-700">
                {loading ? 'ডেটা আসছে…' : 'এই সময়ে লোকেশনের কোনো তথ্য নেই'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-gray-500">
                নতুন ভিজিট থেকে দেশ ও শহর যোগ হবে। লোকালহোস্টে লোকেশন পাওয়া যায় না, তাই সেখানে
                শুধু সোর্স দেখা যাবে।
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3 font-semibold">দেশ</th>
                    <th className="py-2 pr-3 font-semibold">শহর</th>
                    <th className="py-2 pr-3 text-right font-semibold">ভিজিট</th>
                    <th className="py-2 text-right font-semibold">ইউনিক</th>
                  </tr>
                </thead>
                <tbody>
                  {locations.map((entry) => (
                    <tr key={entry.key} className="border-b last:border-0 hover:bg-gray-50">
                      <td className="py-3 pr-3">
                        <span className="mr-2">{flagEmoji(entry.country)}</span>
                        <span className="font-medium text-gray-900">
                          {countryName(entry.country, lang)}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-gray-600">{entry.city || '—'}</td>
                      <td className="py-3 pr-3 text-right font-semibold text-gray-900">
                        {bnNumber(entry.views)}
                      </td>
                      <td className="py-3 text-right text-gray-600">
                        {bnNumber(entry.visitors)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-lg bg-white shadow">
        <div className="flex flex-col gap-1 border-b p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-gray-900">সর্বাধিক দেখা পণ্য</h2>
            <p className="text-xs text-gray-500">
              ভিজিট সংখ্যা অনুযায়ী সাজানো; সাপ্লায়ার লিংক শুধু এখানেই দেখা যায়।
            </p>
          </div>
          <Link
            to="/admin/products"
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            সব পণ্য দেখুন →
          </Link>
        </div>
        <div className="p-6">
          {topProducts.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">
              {loading ? 'ডেটা আসছে…' : 'কোনো পণ্য দেখার তথ্য এখনো নেই'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3 font-semibold">#</th>
                    <th className="py-2 pr-3 font-semibold">পণ্য</th>
                    <th className="py-2 pr-3 text-right font-semibold">ভিজিট</th>
                    <th className="py-2 pr-3 text-right font-semibold">ইউনিক</th>
                    <th className="py-2 pr-3 font-semibold">সোর্স</th>
                    <th className="py-2 font-semibold">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((entry, index) => {
                    const product = entry.product
                    const source = product ? getProductSource(product) : null
                    return (
                      <tr key={entry.id} className="border-b last:border-0 hover:bg-gray-50">
                        <td className="py-3 pr-3 text-xs font-bold text-gray-400">
                          {index + 1}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-3">
                            <ProductThumb product={product} />
                            <div className="min-w-0">
                              {product?.slug ? (
                                <Link
                                  to={`/products/${product.slug}`}
                                  className="line-clamp-2 font-medium text-gray-900 hover:text-blue-600"
                                  title={product.name}
                                >
                                  {product.name}
                                </Link>
                              ) : (
                                <p className="font-medium text-gray-900">
                                  {product?.name || `পণ্য #${entry.id}`}
                                </p>
                              )}
                              {product ? (
                                <p className="mt-0.5 text-xs text-gray-500">
                                  {`স্টক: ${bnNumber(product.stock)} · দাম: ৳${bnNumber(product.price)}`}
                                </p>
                              ) : (
                                <p className="mt-0.5 text-xs text-amber-600">
                                  পণ্যটি ক্যাটালগে পাওয়া যায়নি
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold text-gray-900">
                          {bnNumber(entry.views)}
                        </td>
                        <td className="py-3 pr-3 text-right text-gray-600">
                          {bnNumber(entry.visitors)}
                        </td>
                        <td className="py-3 pr-3">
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
                        <td className="py-3">
                          {product ? (
                            <Link
                              to={`/admin/products/edit/${product.id}`}
                              className="rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
                            >
                              এডিট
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
      </div>

      <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs leading-relaxed text-gray-500">
        <p className="font-semibold text-gray-700">কীভাবে হিসাব হয়</p>
        <p className="mt-1">
          প্রতিটি ভিজিট একটি অ্যানোনিমাস ডিভাইস আইডি দিয়ে গণনা করা হয়। একই ডিভাইস একই দিনে একবারই
          “ইউনিক ভিজিটর” হিসেবে গোনা হয়। সোর্স আসে রেফারার, UTM ট্যাগ ও ইন-অ্যাপ ব্রাউজার থেকে;
          লোকেশন আসে হোস্টিং CDN-এর IP-ভিত্তিক দেশ/শহর হেডার থেকে — IP কোথাও সংরক্ষণ করা হয় না।
          প্রোডাকশনে ডেটা Supabase-এ জমা থাকে; লোকালহোস্টে শুধু এই ব্রাউজারে জমা হয় যাতে পরীক্ষার
          ভিজিট আসল সংখ্যা নষ্ট না করে। Google Analytics-এর পাশাপাশি এটি প্রথম-পক্ষের কাউন্টার।
        </p>
      </div>
    </div>
  )
}

export default AdminAnalytics
