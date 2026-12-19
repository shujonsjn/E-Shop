import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useAdminLang } from '../i18n/AdminLanguage'
import { Search, Wallet, Truck, Smartphone, Receipt } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'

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
  Pending: 'bg-amber-100 text-amber-800',
  Confirmed: 'bg-blue-100 text-blue-800',
  Packed: 'bg-indigo-100 text-indigo-800',
  Shipped: 'bg-purple-100 text-purple-800',
  'Out for Delivery': 'bg-cyan-100 text-cyan-800',
  Delivered: 'bg-emerald-100 text-emerald-800',
  Cancelled: 'bg-red-100 text-red-700',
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

const AdminPayments = () => {
  const { orders } = useAuth()
  const { settings, saveSettingsNow, updatePaymentMethod } = useSettings()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)

  const [activeTab, setActiveTab] = useState('collections')
  const [search, setSearch] = useState('')
  const [methodFilter, setMethodFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const paymentMethods =
    settings.paymentMethods && typeof settings.paymentMethods === 'object'
      ? Object.entries(settings.paymentMethods)
      : []

  const methodLabel = (order) => {
    const key = String(order?.paymentMethod || '').toLowerCase()
    const configured = settings.paymentMethods?.[key]
    const fallback = methodFallback[key]
    if (isEn) return configured?.name || fallback?.en || key || '—'
    return configured?.name_bn || configured?.name || fallback?.bn || key || '—'
  }

  const methodOptionLabel = (key) => {
    const configured = settings.paymentMethods?.[key]
    const fallback = methodFallback[key]
    if (isEn) return configured?.name || fallback?.en || key
    return configured?.name_bn || configured?.name || fallback?.bn || key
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
  const paidOrders = allOrders.filter((order) => order?.status !== 'Cancelled')

  const totalValue = paidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0)
  const deliveredValue = paidOrders
    .filter((order) => order?.status === 'Delivered')
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0)
  const pendingValue = paidOrders
    .filter((order) => order?.status !== 'Delivered')
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0)
  const prepaidOrders = paidOrders.filter(
    (order) => String(order?.paymentMethod || '').toLowerCase() !== 'cod'
  )
  const prepaidValue = prepaidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0)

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
  }, [allOrders, methodFilter, statusFilter, query, isEn, settings.paymentMethods])

  const filteredTotal = filteredOrders
    .filter((order) => order?.status !== 'Cancelled')
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0)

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
    { key: 'collections', label: tx('পেমেন্ট কালেকশন', 'Payment Collections'), count: allOrders.length },
    { key: 'methods', label: tx('পেমেন্ট মেথড', 'Payment Methods'), count: paymentMethods.length },
  ]

  return (
    <div className="pb-10">
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} className="mb-5" />

      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
          {tx('পেমেন্ট ও কালেকশন', 'Payments & Collections')}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          {tx(
            'প্রতিটি অর্ডারের পেমেন্টের ধরন, প্রেরকের নম্বর, ট্রানজেকশন আইডি ও আদায়ের অবস্থা দেখুন এবং চেকআউটের পেমেন্ট মেথড চালু বা বন্ধ করুন।',
            'See every order’s payment method, sender number, transaction ID and collection status, and turn checkout payment methods on or off.'
          )}
        </p>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('মোট আদায়যোগ্য', 'Total Order Value')}</p>
              <p className="mt-1 text-2xl font-bold text-gray-900">{formatMoney(totalValue)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {tx('বাতিল অর্ডার বাদে', 'Cancelled orders excluded')} · {paidOrders.length}
                {tx('টি অর্ডার', ' orders')}
              </p>
            </div>
            <span className="rounded-lg bg-gray-100 p-2 text-gray-600">
              <Receipt size={22} />
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('ডেলিভারিতে আদায়', 'Collected on Delivery')}</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">{formatMoney(deliveredValue)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {tx('ডেলিভারি সম্পন্ন অর্ডার', 'Delivered orders')}
              </p>
            </div>
            <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <Wallet size={22} />
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('বাকি আদায়', 'Pending Collection')}</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">{formatMoney(pendingValue)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {tx('এখনো ডেলিভারি হয়নি', 'Not delivered yet')}
              </p>
            </div>
            <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <Truck size={22} />
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('মোবাইল ব্যাংকিং / অগ্রিম', 'Mobile Banking / Prepaid')}</p>
              <p className="mt-1 text-2xl font-bold text-blue-600">{formatMoney(prepaidValue)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {prepaidOrders.length}
                {tx('টি অর্ডার', ' orders')}
              </p>
            </div>
            <span className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <Smartphone size={22} />
            </span>
          </div>
        </div>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === tab.key
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            {tab.label}
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                activeTab === tab.key ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {activeTab === 'collections' && (
        <div>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search
                size={17}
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
                className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <select
              value={methodFilter}
              onChange={(event) => setMethodFilter(event.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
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
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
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

          <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-sm">
                <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                  <tr>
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
                    const isCod = String(order?.paymentMethod || '').toLowerCase() === 'cod'
                    const details = order?.paymentDetails || {}
                    const isCancelled = order?.status === 'Cancelled'
                    return (
                      <tr
                        key={order.id}
                        className={isCancelled ? 'bg-red-50/40' : 'hover:bg-gray-50/60'}
                      >
                        <td className="px-4 py-3 align-top">
                          <p className="font-semibold text-gray-900">#{order.id}</p>
                          <p className="mt-0.5 text-xs text-gray-500">
                            {formatDateTime(order.createdAt || order.created_at, isEn)}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-medium text-gray-900">{customerName(order)}</p>
                          <p className="mt-0.5 text-xs text-gray-500">{customerPhone(order)}</p>
                        </td>
                        <td className="px-4 py-3 align-top font-medium text-gray-900">
                          {methodLabel(order)}
                          {!isCod && (
                            <p className="mt-0.5 text-xs font-normal text-gray-500">
                              {tx('অগ্রিম / মোবাইল পেমেন্ট', 'Prepaid / mobile payment')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-gray-700">
                          {isCod ? (
                            <span className="text-xs text-gray-400">
                              {tx('প্রযোজ্য নয়', 'Not applicable')}
                            </span>
                          ) : (
                            details.senderNumber || (
                              <span className="text-xs text-gray-400">
                                {tx('দেওয়া হয়নি', 'Not provided')}
                              </span>
                            )
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-gray-700">
                          {isCod ? (
                            <span className="text-xs text-gray-400">
                              {tx('প্রযোজ্য নয়', 'Not applicable')}
                            </span>
                          ) : (
                            <span className="break-all">
                              {details.transactionId || (
                                <span className="text-xs text-gray-400">
                                  {tx('দেওয়া হয়নি', 'Not provided')}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                          <p
                            className={`font-semibold ${
                              isCancelled ? 'text-gray-400 line-through' : 'text-gray-900'
                            }`}
                          >
                            {formatMoney(order.total)}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              statusStyles[order?.status] || 'bg-gray-100 text-gray-700'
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
            {filteredOrders.length === 0 && (
              <p className="py-10 text-center text-sm text-gray-500">
                {tx('কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি', 'No payment records found')}
              </p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'methods' && (
        <div className="space-y-4">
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
            return (
              <div key={key} className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-gray-900">{method.name || key}</h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {usedCount}
                      {tx('টি অর্ডারে ব্যবহার হয়েছে', ' orders used this method')}
                    </p>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(method.enabled)}
                      onChange={(event) => {
                        updatePaymentMethod(key, { enabled: event.target.checked })
                        notifyUpdated()
                      }}
                      className="h-5 w-5"
                    />
                    <span className="text-sm font-medium">{tx('চালু', 'Enabled')}</span>
                  </label>
                </div>
                {(key === 'bkash' || key === 'nagad' || key === 'rocket') && method.enabled && (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        {tx('অ্যাকাউন্ট নম্বর', 'Account number')}
                      </label>
                      <input
                        type="text"
                        value={method.number || ''}
                        onChange={(event) =>
                          updatePaymentMethod(key, { number: event.target.value })
                        }
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        placeholder="01XXXXXXXXX"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        {tx('নির্দেশনা (ইংরেজি)', 'Instructions (English)')}
                      </label>
                      <textarea
                        value={method.instructions || ''}
                        onChange={(event) =>
                          updatePaymentMethod(key, { instructions: event.target.value })
                        }
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                        rows={3}
                        placeholder={tx(
                          'ইংরেজি মোডে দেখানো নির্দেশনা',
                          'Instructions shown in English mode'
                        )}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        {tx('নির্দেশনা (বাংলা)', 'Instructions (Bangla)')}
                      </label>
                      <textarea
                        value={method.instructions_bn || ''}
                        onChange={(event) =>
                          updatePaymentMethod(key, { instructions_bn: event.target.value })
                        }
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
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
            )
          })}
          {paymentMethods.length === 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              {tx(
                'কোনো পেমেন্ট মেথড পাওয়া যায়নি। পেজ রিফ্রেশ করুন বা সেটিংস যাচাই করুন।',
                'No payment methods found. Refresh the page or check the settings.'
              )}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default AdminPayments
