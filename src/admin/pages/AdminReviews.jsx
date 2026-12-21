import { useMemo, useState } from 'react'
import { MessageSquareText, Search, Star, Trash2, X } from 'lucide-react'
import { useReview } from '../../context/ReviewContext'
import { useProducts } from '../../context/ProductsContext'
import { useAdminLang } from '../i18n/AdminLanguage'
import {
  ADMIN_ICON_BTN,
  ADMIN_TABLE_HEAD_ROW,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
} from '../../components/admin/AdminUI'

const AdminReviews = () => {
  const { reviews, deleteReview } = useReview()
  const { products } = useProducts()
  const { lang } = useAdminLang()
  const locale = lang === 'en' ? 'en-GB' : 'bn-BD'
  const [query, setQuery] = useState('')
  const [ratingFilter, setRatingFilter] = useState('all')

  const productName = (productId) => {
    const product = products.find((p) => String(p.id) === String(productId))
    return product ? product.name : 'অজানা পণ্য'
  }

  const formatDate = (value) => {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '—'
    return date.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return reviews.filter((review) => {
      if (ratingFilter !== 'all' && Number(review.rating) !== Number(ratingFilter)) return false
      if (!needle) return true
      return [productName(review.productId), review.userName, review.comment]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [reviews, query, ratingFilter, products])

  const filtersActive = ratingFilter !== 'all' || Boolean(query.trim())
  const average =
    reviews.length > 0
      ? reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0) / reviews.length
      : 0

  const renderStars = (rating) => {
    const value = Number(rating) || 0
    return (
      <span
        className="inline-flex items-center gap-0.5"
        role="img"
        aria-label={`${value} / 5`}
        title={`${value} / 5`}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            size={14}
            aria-hidden="true"
            className={star <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}
          />
        ))}
      </span>
    )
  }

  const clearFilters = () => {
    setQuery('')
    setRatingFilter('all')
  }

  return (
    <div>
      <AdminPageHeader
        icon={MessageSquareText}
        title="রিভিউ ব্যবস্থাপনা"
        description="কাস্টমারদের দেওয়া রিভিউ দেখুন, খুঁজুন ও প্রয়োজনে মুছে ফেলুন"
      />

      <AdminPanel className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="পণ্য, কাস্টমার বা মন্তব্য খুঁজুন…"
              aria-label="পণ্য, কাস্টমার বা মন্তব্য খুঁজুন"
              className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="সার্চ মুছুন"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value)}
              aria-label="রেটিং অনুযায়ী ফিল্টার"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20"
            >
              <option value="all">সব রেটিং</option>
              {[5, 4, 3, 2, 1].map((rating) => (
                <option key={rating} value={rating}>
                  {`${rating} স্টার`}
                </option>
              ))}
            </select>
            {filtersActive && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#EF4A23] transition hover:bg-orange-50"
              >
                ফিল্টার মুছুন
              </button>
            )}
            <span className="ml-auto whitespace-nowrap text-xs text-gray-500">
              {filtersActive
                ? `${filtered.length.toLocaleString('en-US')} / ${reviews.length.toLocaleString('en-US')}টি রিভিউ`
                : `মোট ${reviews.length.toLocaleString('en-US')}টি রিভিউ · গড় ${average.toFixed(1)}`}
            </span>
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">পণ্য</th>
                  <th className="px-5 py-3">কাস্টমার</th>
                  <th className="px-5 py-3">রেটিং</th>
                  <th className="px-5 py-3">মন্তব্য</th>
                  <th className="px-5 py-3">তারিখ</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((review) => (
                  <tr key={review.id} className="transition hover:bg-orange-50/30">
                    <td className="px-5 py-3.5 font-medium text-gray-900" data-no-i18n>
                      <span className="line-clamp-2 max-w-[14rem]">{productName(review.productId)}</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-gray-700" data-no-i18n>
                      {review.userName || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">{renderStars(review.rating)}</td>
                    <td className="px-5 py-3.5 text-sm text-gray-600">
                      <p className="max-w-xs leading-relaxed" title={review.comment || ''} data-no-i18n>
                        {review.comment || '—'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-500">
                      {formatDate(review.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm('আপনি কি নিশ্চিত এই রিভিউটি মুছে ফেলতে চান?')) {
                              deleteReview(review.id)
                            }
                          }}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                          title="রিভিউ মুছুন"
                          aria-label={`${review.userName || 'কাস্টমার'}-এর রিভিউ মুছুন`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : reviews.length === 0 ? (
          <AdminEmptyState
            icon={MessageSquareText}
            title="এখনো কোনো রিভিউ নেই"
            description="কাস্টমাররা রিভিউ দিলে সেগুলো এখানে দেখা যাবে।"
          />
        ) : (
          <AdminEmptyState
            icon={Search}
            title="কোনো রিভিউ মেলেনি"
            description="অন্য শব্দ বা রেটিং দিয়ে খুঁজে দেখুন।"
            action={
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg bg-[#EF4A23] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
              >
                ফিল্টার মুছুন
              </button>
            }
          />
        )}
      </AdminPanel>
    </div>
  )
}

export default AdminReviews
