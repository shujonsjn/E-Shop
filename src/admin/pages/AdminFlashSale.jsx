import { useMemo, useState } from 'react'
import { CalendarClock, CheckCircle2, Search, Timer, X, Zap } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import { useProducts } from '../../context/ProductsContext'
import { useSettings } from '../../context/SettingsContext'
import {
  defaultFlashSale,
  getFlashSaleStatus,
  getFlashSaleRemaining,
} from '../../utils/flashSale'

const pad = (value) => String(value).padStart(2, '0')

// ISO string -> value for <input type="datetime-local"> in the admin's timezone.
const toInputValue = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

// <input type="datetime-local"> -> ISO string, so the cloud row is timezone-safe.
const fromInputValue = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

const statusText = {
  off: 'বন্ধ',
  upcoming: 'শুরু হবে',
  active: 'চলছে',
  ended: 'শেষ হয়েছে',
}

const statusClass = {
  off: 'bg-gray-100 text-gray-600',
  upcoming: 'bg-amber-100 text-amber-800',
  active: 'bg-green-100 text-green-800',
  ended: 'bg-gray-200 text-gray-600',
}

const fieldClass =
  'w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-orange-100'

const AdminFlashSale = () => {
  const { products } = useProducts()
  const { settings, updateSettings, saveSettingsNow } = useSettings()
  const [query, setQuery] = useState('')

  const flashSale = { ...defaultFlashSale, ...(settings.flashSale || {}) }
  const productIds = (Array.isArray(flashSale.productIds) ? flashSale.productIds : []).map(String)
  const status = getFlashSaleStatus(flashSale)
  const remaining = getFlashSaleRemaining(flashSale)

  const patch = (updates) => updateSettings({ flashSale: { ...flashSale, ...updates } })

  const selectedProducts = productIds
    .map((id) => products.find((product) => String(product.id) === id))
    .filter(Boolean)

  const visibleProducts = useMemo(() => {
    const search = query.trim().toLowerCase()
    if (!search) return products
    return products.filter((product) =>
      [product.name, product.name_bn, product.category, product.brand]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(search)
    )
  }, [products, query])

  const toggleProduct = (id) => {
    const key = String(id)
    const next = productIds.includes(key)
      ? productIds.filter((value) => value !== key)
      : [...productIds, key]
    patch({ productIds: next })
  }

  const applyPreset = (hours) => {
    const now = new Date()
    patch({
      startsAt: now.toISOString(),
      endsAt: new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString(),
    })
  }

  const handleSave = () => {
    if (flashSale.enabled && productIds.length === 0) {
      toast.error('ফ্ল্যাশ সেলে অন্তত একটি পণ্য নির্বাচন করুন')
      return false
    }
    if (flashSale.startsAt && flashSale.endsAt) {
      const start = new Date(flashSale.startsAt).getTime()
      const end = new Date(flashSale.endsAt).getTime()
      if (end <= start) {
        toast.error('শেষের সময় শুরুর সময়ের পরে হতে হবে')
        return false
      }
    }
    return saveSettingsNow()
  }

  return (
    <div>
      <AdminSaveBar onSave={handleSave} keys={['settings']} />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ফ্ল্যাশ সেল</h1>
          <p className="mt-1 text-gray-500">সময়সীমা ঠিক করে নির্বাচিত পণ্য ফ্ল্যাশ সেলে দেখান</p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusClass[status]}`}
        >
          <Timer size={13} /> {statusText[status]}
        </span>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Sale settings */}
        <div className="min-w-0 space-y-5">
          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={Boolean(flashSale.enabled)}
                onChange={(e) => patch({ enabled: e.target.checked })}
                className="mt-0.5 h-5 w-5 rounded border-gray-300 text-[#EF4A23] focus:ring-[#EF4A23]"
              />
              <span>
                <span className="block text-sm font-semibold text-gray-900">ফ্ল্যাশ সেল চালু</span>
                <span className="mt-0.5 block text-xs text-gray-500">
                  বন্ধ থাকলে হোম পেজে ফ্ল্যাশ সেল সেকশন দেখাবে না।
                </span>
              </span>
            </label>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-gray-900">লেখা</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="mb-1 block text-sm font-medium text-gray-700">শিরোনাম (ইংরেজি)</label>
                <input
                  type="text"
                  value={flashSale.title || ''}
                  onChange={(e) => patch({ title: e.target.value })}
                  className={fieldClass}
                  placeholder="Flash Sale"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-sm font-medium text-gray-700">শিরোনাম (বাংলা)</label>
                <input
                  type="text"
                  value={flashSale.titleBn || ''}
                  onChange={(e) => patch({ titleBn: e.target.value })}
                  className={fieldClass}
                  placeholder="ফ্ল্যাশ সেল"
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-sm font-medium text-gray-700">উপ-শিরোনাম (ইংরেজি)</label>
                <input
                  type="text"
                  value={flashSale.subtitle || ''}
                  onChange={(e) => patch({ subtitle: e.target.value })}
                  className={fieldClass}
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-sm font-medium text-gray-700">উপ-শিরোনাম (বাংলা)</label>
                <input
                  type="text"
                  value={flashSale.subtitleBn || ''}
                  onChange={(e) => patch({ subtitleBn: e.target.value })}
                  className={fieldClass}
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-gray-900">
              <CalendarClock size={16} /> সময়সীমা
            </h2>
            <div className="grid grid-cols-1 gap-3">
              <div className="min-w-0">
                <label className="mb-1 block text-sm font-medium text-gray-700">শুরুর সময়</label>
                <input
                  type="datetime-local"
                  value={toInputValue(flashSale.startsAt)}
                  onChange={(e) => patch({ startsAt: fromInputValue(e.target.value) })}
                  className={fieldClass}
                />
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-sm font-medium text-gray-700">শেষের সময়</label>
                <input
                  type="datetime-local"
                  value={toInputValue(flashSale.endsAt)}
                  onChange={(e) => patch({ endsAt: fromInputValue(e.target.value) })}
                  className={fieldClass}
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              তারিখ ও সময় আপনার নিজের লোকাল সময় অনুযায়ী।
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPreset(24)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                ২৪ ঘণ্টার সেল
              </button>
              <button
                type="button"
                onClick={() => applyPreset(72)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                ৩ দিনের সেল
              </button>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-gray-500">
              <li>শুরুর সময় খালি রাখলে সেভ করার সাথে সাথেই সেল শুরু হবে।</li>
              <li>শেষের সময় না দিলে কাউন্টডাউন দেখাবে না।</li>
              <li>শেষের সময় পার হলে সেকশনটি নিজে থেকেই লুকিয়ে যাবে।</li>
            </ul>
            {flashSale.enabled && status === 'active' && remaining != null && (
              <p className="mt-3 flex items-center gap-1 text-xs font-medium text-green-700">
                <CheckCircle2 size={13} /> এই মুহূর্তে সেল চলছে।
              </p>
            )}
          </div>
        </div>

        {/* Product picker */}
        <div className="min-w-0 rounded-xl border border-gray-200 bg-white">
          <div className="border-b border-gray-100 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-gray-900">
                <Zap size={16} className="shrink-0" /> ফ্ল্যাশ সেলে দেখানো পণ্য
              </h2>
              <span className="shrink-0 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-medium text-[#EF4A23]">
                নির্বাচিত পণ্য: <strong>{selectedProducts.length}</strong>
              </span>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="পণ্য খুঁজুন"
                  className={`${fieldClass} pl-9 pr-8`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="সার্চ মুছুন"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              {productIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => patch({ productIds: [] })}
                  className="w-full shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-100 sm:w-auto"
                >
                  সব বাদ দিন
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[520px] divide-y divide-gray-100 overflow-y-auto">
            {visibleProducts.map((product) => {
              const selected = productIds.includes(String(product.id))
              const hasDiscount = Number(product.oldPrice) > Number(product.price)
              return (
                <label
                  key={product.id}
                  className={`flex cursor-pointer items-center gap-3 px-4 py-3 transition ${
                    selected ? 'bg-amber-50' : 'hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleProduct(product.id)}
                    className="h-4 w-4 shrink-0 rounded border-gray-300 text-[#EF4A23] focus:ring-[#EF4A23]"
                  />
                  {product.image ? (
                    <img
                      src={product.image}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded-lg border border-gray-100 object-cover"
                    />
                  ) : (
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-gray-100 text-xs font-semibold text-gray-400">
                      {(product.name || '?').charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-sm font-medium text-gray-900"
                      title={product.name}
                    >
                      {product.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                      <span>৳{Number(product.price || 0).toLocaleString('en-US')}</span>
                      {hasDiscount && (
                        <span className="rounded bg-green-100 px-1.5 py-0.5 font-semibold text-green-700">
                          -
                          {Math.round(
                            ((Number(product.oldPrice) - Number(product.price)) /
                              Number(product.oldPrice)) *
                              100
                          )}
                          %
                        </span>
                      )}
                    </div>
                    {selected && !hasDiscount && (
                      <p className="mt-1 text-[11px] leading-snug text-amber-700">
                        ছাড় দেখাতে পুরোনো দাম বাড়ান
                      </p>
                    )}
                  </div>
                </label>
              )
            })}
            {visibleProducts.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-gray-500">কোনো পণ্য পাওয়া যায়নি</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default AdminFlashSale
