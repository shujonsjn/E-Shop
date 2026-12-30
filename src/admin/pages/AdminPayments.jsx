import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useAdminLang } from '../i18n/AdminLanguage'
import { Search, Wallet, Truck, Smartphone, Receipt, X, ChevronDown } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import AdminDateFilter from '../../components/admin/AdminDateFilter'
import ImageUpload from '../../components/admin/ImageUpload'
import { createDateRange, inDateRange } from '../../utils/dateRange'
import { completedRefundTotal, orderNetTotal } from '../../utils/returns'
import { defaultPaymentLogo } from '../../utils/paymentLogos'
import {
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  ADMIN_TABLE_HEAD_ROW,
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminStatCard,
} from '../../components/admin/AdminUI'

const methodFallback = {
  cod: { bn: 'ক্যাশ অন ডেলিভারি', en: 'Cash on Delivery' },
  bkash: { bn: 'বিকাশ', en: 'bKash' },
  nagad: { bn: 'নগদ', en: 'Nagad' },
  rocket: { bn: 'রকেট', en: 'Rocket' },
  card: { bn: 'কার্ড', en: 'Card' },
}

const statusLabels = {
  Pending: { bn: 'অপেক্ষমাণ', en: 'Pending' },
  Confirmed: { bn: 'কনফার্মড', en: 'Confirmed' },
  Packed: { bn: 'প্যাক করা হয়েছে', en: 'Packed' },
  Shipped: { bn: 'শিপড', en: 'Shipped' },
  'Out for Delivery': { bn: 'ডেলিভারির পথে', en: 'Out for Delivery' },
  Delivered: { bn: 'ডেলিভারি সম্পন্ন', en: 'Delivered' },
  Cancelled: { bn: 'বাতিল', en: 'Cancelled' },
}

const statusStyles = {
  Pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  Confirmed: 'bg-blue-50 text-blue-700 ring-blue-200',
  Packed: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  Shipped: 'bg-purple-50 text-purple-700 ring-purple-200',
  'Out for Delivery': 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  Delivered: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Cancelled: 'bg-red-50 text-red-700 ring-red-200',
}

const formatMoney = (value) => {
  const amount = Number(value) || 0
  return `৳${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
}

const toDate = (value) => {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const formatDateTime = (value, isEn) => {
  const date = toDate(value)
  if (!date) return '—'
  return `${date.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })} ${date.toLocaleTimeString(isEn ? 'en-GB' : 'bn-BD', {
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

const prettyKey = (key) => {
  const value = String(key || '')
  if (!value) return '—'
  return value.charAt(0).toUpperCase() + value.slice(1)
}

const AdminPayments = () => {
  const { orders } = useAuth()
  const { settings, saveSettingsNow, updatePaymentMethod } = useSettings()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)

  const [activeTab, setActiveTab] = useState('collections')
  const [expandedMethod, setExpandedMethod] = useState(null)
  const [search, setSearch] = useState('')
  const [methodFilter, setMethodFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [dateRange, setDateRange] = useState(() => createDateRange('today'))

  const paymentMethods =
    settings.paymentMethods && typeof settings.paymentMethods === 'object'
      ? Object.entries(settings.paymentMethods)
      : []

  const methodLabel = (order) => {
    const key = String(order?.paymentMethod || '').toLowerCase()
    const configured = settings.paymentMethods?.[key]
    const fallback = methodFallback[key]
    if (isEn) return configured?.name || fallback?.en || prettyKey(key)
    return configured?.name_bn || configured?.name || fallback?.bn || prettyKey(key)
  }

  const methodOptionLabel = (key) => {
    const configured = settings.paymentMethods?.[key]
    const fallback = methodFallback[key]
    if (isEn) return configured?.name || fallback?.en || prettyKey(key)
    return configured?.name_bn || configured?.name || fallback?.bn || prettyKey(key)
  }

  const statusLabel = (value) => {
    const found = statusLabels[value]
    return found ? (isEn ? found.en : found.bn) : value || '—'
  }

  const customerName = (order) =>
    order?.shippingAddress?.fullName ||
    order?.userName ||
    order?.fullName ||
    tx('অতিথি', 'Guest')

  const customerPhone = (order) =>
    order?.phone || order?.shippingAddress?.phone || order?.userPhone || '—'

  const allOrders = Array.isArray(orders) ? orders : []
  // Summary cards and the payment table both follow the date filter (Today by default).
  const rangeOrders = allOrders.filter((order) =>
    inDateRange(order?.createdAt || order?.created_at, dateRange)
  )
  const paidOrders = rangeOrders.filter((order) => order?.status !== 'Cancelled')

  // Completed return / exchange refunds reduce every collection figure.
  const refundedTotal = paidOrders.reduce((sum, order) => sum + completedRefundTotal(order), 0)
  const totalValue = paidOrders.reduce((sum, order) => sum + orderNetTotal(order), 0)
  const deliveredOrders = paidOrders.filter((order) => order?.status === 'Delivered')
  const deliveredValue = deliveredOrders.reduce((sum, order) => sum + orderNetTotal(order), 0)
  const pendingValue = paidOrders
    .filter((order) => order?.status !== 'Delivered')
    .reduce((sum, order) => sum + orderNetTotal(order), 0)
  const prepaidOrders = paidOrders.filter(
    (order) => String(order?.paymentMethod || '').toLowerCase() !== 'cod'
  )
  const prepaidValue = prepaidOrders.reduce((sum, order) => sum + orderNetTotal(order), 0)

  const statusOptions = useMemo(() => {
    const set = new Set(Object.keys(statusLabels))
    allOrders.forEach((order) => {
      if (order?.status) set.add(order.status)
    })
    return Array.from(set)
  }, [allOrders])

  const methodOptions = useMemo(() => {
    const set = new Set(['cod', 'bkash', 'nagad', 'rocket', 'card'])
    allOrders.forEach((order) => {
      const key = String(order?.paymentMethod || '').toLowerCase()
      if (key) set.add(key)
    })
    return Array.from(set)
  }, [allOrders])

  const query = search.trim().toLowerCase()

  const filteredOrders = useMemo(() => {
    return allOrders
      .filter((order) => inDateRange(order?.createdAt || order?.created_at, dateRange))
      .filter((order) => {
        const key = String(order?.paymentMethod || '').toLowerCase()
        if (methodFilter !== 'all' && key !== methodFilter) return false
        if (statusFilter !== 'all' && order?.status !== statusFilter) return false
        if (!query) return true
        const details = order?.paymentDetails || {}
        return [
          order?.id,
          order?.status,
          order?.paymentMethod,
          methodLabel(order),
          details.senderNumber,
          details.transactionId,
          customerName(order),
          customerPhone(order),
          order?.userEmail,
          order?.orderNotes,
          order?.adminNote,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      })
      .sort(
        (a, b) =>
          (toDate(b?.createdAt || b?.created_at)?.getTime() || 0) -
          (toDate(a?.createdAt || a?.created_at)?.getTime() || 0)
      )
  }, [allOrders, dateRange, methodFilter, statusFilter, query, isEn, settings.paymentMethods])

  const filteredTotal = filteredOrders
    .filter((order) => order?.status !== 'Cancelled')
    .reduce((sum, order) => sum + orderNetTotal(order), 0)

  const hasActiveFilters = Boolean(
    search.trim() ||
      methodFilter !== 'all' ||
      statusFilter !== 'all' ||
      dateRange.preset !== 'today'
  )
  const clearFilters = () => {
    setSearch('')
    setMethodFilter('all')
    setStatusFilter('all')
    setDateRange(createDateRange('today'))
  }

  // SettingsContext keeps payment method changes as a draft until Save is pressed.
  const notifyUpdated = () => {
    toast.success(
      tx(
        'পরিবর্তন হয়েছে — উপরের সেভ বাটনে চাপুন',
        'Changed — press the Save button above'
      )
    )
  }

  const tabs = [
    {
      key: 'collections',
      label: tx('পেমেন্ট কালেকশন', 'Payment Collections'),
      count: rangeOrders.length,
    },
    {
      key: 'methods',
      label: tx('পেমেন্ট মেথড', 'Payment Methods'),
      count: paymentMethods.length,
    },
  ]

  return (
    <div className="pb-10">
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />

      <AdminPageHeader
        icon={Wallet}
        title={tx('পেমেন্ট ও কালেকশন', 'Payments & Collections')}
        description={tx(
          'প্রতিটি অর্ডারের পেমেন্টের ধরন, প্রেরকের নম্বর, ট্রানজেকশন আইডি ও আদায়ের অবস্থা দেখুন এবং চেকআউটের পেমেন্ট মেথড চালু বা বন্ধ করুন।',
          'See every order’s payment method, sender number, transaction ID and collection status, and turn checkout payment methods on or off.'
        )}
        actions={<AdminDateFilter value={dateRange} onChange={setDateRange} />}
      />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          icon={Receipt}
          tone="gray"
          label={tx('মোট অর্ডার মূল্য', 'Total order value')}
          value={formatMoney(totalValue)}
          hint={`${tx('বাতিল অর্ডার বাদে', 'Cancelled orders excluded')} · ${paidOrders.length}${tx('টি অর্ডার', ' orders')}${
            refundedTotal > 0
              ? ` · ${tx('রিফান্ড বাদে', 'net of refunds')} ${formatMoney(refundedTotal)}`
              : ''
          }`}
        />
        <AdminStatCard
          icon={Wallet}
          tone="green"
          label={tx('ডেলিভারি সম্পন্ন অর্ডারের মূল্য', 'Delivered order value')}
          value={formatMoney(deliveredValue)}
          hint={`${deliveredOrders.length}${tx('টি অর্ডার', ' orders')}`}
        />
        <AdminStatCard
          icon={Truck}
          tone="amber"
          label={tx('ডেলিভারি বাকি অর্ডারের মূল্য', 'Undelivered order value')}
          value={formatMoney(pendingValue)}
          hint={tx('এখনো ডেলিভারি হয়নি', 'Not delivered yet')}
        />
        <AdminStatCard
          icon={Smartphone}
          tone="blue"
          label={tx('অগ্রিম / মোবাইল পেমেন্টের মূল্য', 'Prepaid / mobile payment value')}
          value={formatMoney(prepaidValue)}
          hint={`${tx('COD বাদে', 'Excluding COD')} · ${prepaidOrders.length}${tx('টি অর্ডার', ' orders')}`}
        />
      </div>

      <div
        role="tablist"
        aria-label={tx('পেমেন্ট ট্যাব', 'Payment tabs')}
        className="mb-4 flex gap-1 overflow-x-auto border-b border-gray-200"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                active
                  ? 'border-[#EF4A23] text-[#EF4A23]'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  active ? 'bg-orange-50 text-[#EF4A23]' : 'bg-gray-100 text-gray-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          )
        })}
      </div>

      {activeTab === 'collections' && (
        <div>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={tx(
                  'অর্ডার আইডি, কাস্টমার, মোবাইল, প্রেরক বা ট্রানজেকশন আইডি খুঁজুন…',
                  'Search order ID, customer, mobile, sender or transaction ID…'
                )}
                aria-label={tx('পেমেন্ট খুঁজুন', 'Search payments')}
                className={`${ADMIN_INPUT_CLASS} pl-9 pr-9`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={tx('সার্চ মুছুন', 'Clear search')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <select
              value={methodFilter}
              onChange={(event) => setMethodFilter(event.target.value)}
              className={`${ADMIN_INPUT_CLASS} lg:w-48`}
              aria-label={tx('পেমেন্ট মেথড', 'Payment method')}
            >
              <option value="all">{tx('সব পেমেন্ট মেথড', 'All payment methods')}</option>
              {methodOptions.map((key) => (
                <option key={key} value={key}>
                  {methodOptionLabel(key)}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className={`${ADMIN_INPUT_CLASS} lg:w-44`}
              aria-label={tx('স্ট্যাটাস', 'Status')}
            >
              <option value="all">{tx('সব স্ট্যাটাস', 'All statuses')}</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status)}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-gray-500">
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 font-medium text-gray-700 transition hover:bg-gray-50"
              >
                <X size={12} /> {tx('ফিল্টার মুছুন', 'Clear filters')}
              </button>
            </div>
          )}

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-gray-600">
              {tx(
                `দেখানো হচ্ছে ${filteredOrders.length}টি পেমেন্ট`,
                `Showing ${filteredOrders.length} payment${filteredOrders.length === 1 ? '' : 's'}`
              )}
            </p>
            <p className="font-medium text-gray-800">
              {tx('বাতিল বাদে মোট:', 'Total excluding cancelled:')}{' '}
              <span className="text-emerald-600">{formatMoney(filteredTotal)}</span>
            </p>
          </div>

          <AdminPanel className="overflow-hidden">
            {filteredOrders.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-sm">
                  <thead>
                    <tr className={ADMIN_TABLE_HEAD_ROW}>
                      <th className="px-4 py-3">{tx('তারিখ ও অর্ডার', 'Date & order')}</th>
                      <th className="px-4 py-3">{tx('কাস্টমার', 'Customer')}</th>
                      <th className="px-4 py-3">{tx('পেমেন্ট মেথড', 'Payment method')}</th>
                      <th className="px-4 py-3">{tx('প্রেরকের নম্বর', 'Sender number')}</th>
                      <th className="px-4 py-3">{tx('ট্রানজেকশন আইডি', 'Transaction ID')}</th>
                      <th className="px-4 py-3 text-right">{tx('পরিমাণ', 'Amount')}</th>
                      <th className="px-4 py-3">{tx('অর্ডার স্ট্যাটাস', 'Order status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredOrders.map((order) => {
                      const isCod =
                        String(order?.paymentMethod || '').toLowerCase() === 'cod'
                      const details = order?.paymentDetails || {}
                      const isCancelled = order?.status === 'Cancelled'
                      const refunded = completedRefundTotal(order)
                      return (
                        <tr
                          key={order.id}
                          className={isCancelled ? 'bg-red-50/40' : 'hover:bg-orange-50/30'}
                        >
                          <td className="whitespace-nowrap px-4 py-3 align-top">
                            <p className="font-semibold text-gray-900">#{order.id}</p>
                            <p className="mt-0.5 text-xs text-gray-500">
                              {formatDateTime(order.createdAt || order.created_at, isEn)}
                            </p>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <p className="font-medium text-gray-900" data-no-i18n>
                              {customerName(order)}
                            </p>
                            <p className="mt-0.5 text-xs text-gray-500" data-no-i18n>
                              {customerPhone(order)}
                            </p>
                          </td>
                          <td className="px-4 py-3 align-top font-medium text-gray-900">
                            <span data-no-i18n>{methodLabel(order)}</span>
                            {!isCod && (
                              <p className="mt-0.5 text-xs font-normal text-gray-500">
                                {tx('অগ্রিম / মোবাইল পেমেন্ট', 'Prepaid / mobile payment')}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-gray-700">
                            {isCod ? (
                              <span className="text-gray-400" title={tx('প্রযোজ্য নয়', 'Not applicable')}>
                                —
                              </span>
                            ) : details.senderNumber ? (
                              <span data-no-i18n>{details.senderNumber}</span>
                            ) : (
                              <span className="text-xs text-gray-400">
                                {tx('দেওয়া হয়নি', 'Not provided')}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-gray-700">
                            {isCod ? (
                              <span className="text-gray-400" title={tx('প্রযোজ্য নয়', 'Not applicable')}>
                                —
                              </span>
                            ) : details.transactionId ? (
                              <span className="break-all font-mono text-xs" data-no-i18n>
                                {details.transactionId}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">
                                {tx('দেওয়া হয়নি', 'Not provided')}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                            <p
                              className={`font-semibold ${
                                isCancelled ? 'text-gray-400 line-through' : 'text-gray-900'
                              }`}
                            >
                              {formatMoney(orderNetTotal(order))}
                            </p>
                            {refunded > 0 ? (
                              <p className="mt-0.5 text-[11px] text-amber-700">
                                {tx('রিফান্ড', 'Refund')} −{formatMoney(refunded)}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                                statusStyles[order?.status] ||
                                'bg-gray-50 text-gray-700 ring-gray-200'
                              }`}
                            >
                              {statusLabel(order?.status)}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <AdminEmptyState
                icon={Search}
                title={tx('কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি', 'No payment records found')}
                description={tx(
                  'ফিল্টার বদলে বা মুছে আবার দেখুন।',
                  'Try changing or clearing the filters.'
                )}
                action={
                  hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="rounded-lg bg-[#EF4A23] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
                    >
                      {tx('ফিল্টার মুছুন', 'Clear filters')}
                    </button>
                  ) : null
                }
              />
            )}
          </AdminPanel>
        </div>
      )}

      {activeTab === 'methods' && (
        <div className="space-y-2.5">
          <p className="text-sm text-gray-500">
            {tx(
              'চেকআউটে যে পেমেন্ট অপশনগুলো দেখাবে সেগুলো এখান থেকে চালু বা বন্ধ করুন। পরিবর্তন লাইভ করতে উপরের সেভ বাটনে চাপুন।',
              'Turn the payment options shown at checkout on or off here. Press the Save button above to make changes live.'
            )}
          </p>

          {paymentMethods.map(([key, method]) => {
            if (!method || typeof method !== 'object') return null
            const usedCount = allOrders.filter(
              (order) => String(order?.paymentMethod || '').toLowerCase() === key
            ).length
            const enabled = Boolean(method.enabled)
            const defaultLogo = defaultPaymentLogo(key)
            const logo = method.logo || defaultLogo
            const expanded = expandedMethod === key
            const methodName = isEn
              ? method.name || methodFallback[key]?.en || prettyKey(key)
              : method.name_bn || method.name || methodFallback[key]?.bn || prettyKey(key)
            const detailsId = `payment-method-details-${key}`
            return (
              <AdminPanel key={key}>
                <div className="flex items-center gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setExpandedMethod(expanded ? null : key)}
                    aria-expanded={expanded}
                    aria-controls={detailsId}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4A23]/30"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white">
                      <img
                        src={logo}
                        alt=""
                        aria-hidden="true"
                        className="h-6 w-6 object-contain"
                        onError={(event) => {
                          event.currentTarget.style.visibility = 'hidden'
                        }}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-sm font-semibold text-gray-900 sm:text-base"
                        data-no-i18n
                      >
                        {methodName}
                      </span>
                      <span className="block truncate text-xs text-gray-500">
                        {usedCount}
                        {tx('টি অর্ডারে ব্যবহার হয়েছে', ' orders used this method')}
                      </span>
                    </span>
                    <ChevronDown
                      size={18}
                      className={`shrink-0 text-gray-400 transition-transform ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 sm:px-3">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(event) => {
                        updatePaymentMethod(key, { enabled: event.target.checked })
                        notifyUpdated()
                      }}
                      className="h-4 w-4 rounded border-gray-300 accent-[#EF4A23]"
                    />
                    <span className="text-xs font-medium text-gray-800 sm:text-sm">
                      {enabled ? tx('চালু', 'Enabled') : tx('বন্ধ', 'Disabled')}
                    </span>
                  </label>
                </div>
                {expanded && (
                  <div id={detailsId} className="border-t border-gray-100 px-4 py-4">
                    <ImageUpload
                      label={tx('পেমেন্ট লোগো (ঐচ্ছিক)', 'Payment logo (optional)')}
                      value={logo}
                      onChange={(value) => {
                        updatePaymentMethod(key, { logo: value || defaultLogo })
                        notifyUpdated()
                      }}
                      className="max-w-lg"
                    />
                    <p className="mt-2 text-xs text-gray-500">
                      {tx(
                        'ফুটারের Payment Methods সেকশনে এই লোগোটি দেখানো হবে। লোগো মুছলে ডিফল্ট লোগো ফিরে আসবে।',
                        'This logo is shown in the footer Payment Methods section. Clearing it restores the default logo.'
                      )}
                    </p>
                    {(key === 'bkash' || key === 'nagad' || key === 'rocket') && enabled && (
                      <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                        <div>
                          <label className={ADMIN_LABEL_CLASS}>
                            {tx('অ্যাকাউন্ট নম্বর', 'Account number')}
                          </label>
                          <input
                            type="text"
                            value={method.number || ''}
                            onChange={(event) =>
                              updatePaymentMethod(key, { number: event.target.value })
                            }
                            className={ADMIN_INPUT_CLASS}
                            placeholder="01XXXXXXXXX"
                          />
                        </div>
                        <div>
                          <label className={ADMIN_LABEL_CLASS}>
                            {tx('নির্দেশনা (ইংরেজি)', 'Instructions (English)')}
                          </label>
                          <textarea
                            value={method.instructions || ''}
                            onChange={(event) =>
                              updatePaymentMethod(key, { instructions: event.target.value })
                            }
                            className={ADMIN_INPUT_CLASS}
                            rows={3}
                            placeholder={tx(
                              'ইংরেজি মোডে দেখানো নির্দেশনা',
                              'Instructions shown in English mode'
                            )}
                          />
                        </div>
                        <div>
                          <label className={ADMIN_LABEL_CLASS}>
                            {tx('নির্দেশনা (বাংলা)', 'Instructions (Bangla)')}
                          </label>
                          <textarea
                            value={method.instructions_bn || ''}
                            onChange={(event) =>
                              updatePaymentMethod(key, { instructions_bn: event.target.value })
                            }
                            className={ADMIN_INPUT_CLASS}
                            rows={3}
                            placeholder={tx(
                              'কাস্টমারের জন্য বাংলা পেমেন্ট নির্দেশনা',
                              'Bangla payment instructions for the customer'
                            )}
                          />
                          <p className="mt-1 text-xs text-gray-500">
                            {tx(
                              'খালি রাখলে বাংলা মোডে ইংরেজি নির্দেশনাটাই দেখাবে।',
                              'If empty, the English instructions are shown in Bangla mode.'
                            )}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </AdminPanel>
            )
          })}
          {paymentMethods.length === 0 && (
            <AdminPanel padded className="border-amber-200 bg-amber-50">
              <p className="text-sm text-amber-800">
                {tx(
                  'কোনো পেমেন্ট মেথড পাওয়া যায়নি। পেজ রিফ্রেশ করুন বা সেটিংস যাচাই করুন।',
                  'No payment methods found. Refresh the page or check the settings.'
                )}
              </p>
            </AdminPanel>
          )}
        </div>
      )}
    </div>
  )
}

export default AdminPayments
