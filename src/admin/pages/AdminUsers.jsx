import { Fragment, useMemo, useState } from 'react'
import { ChevronDown, MapPin, Phone, Search, ShoppingBag, Users, Wallet, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

// Stored status values stay English (shared with the storefront and database).
const statusLabels = {
  Pending: 'অপেক্ষমাণ',
  Confirmed: 'কনফার্মড',
  Packed: 'প্যাক করা হয়েছে',
  Shipped: 'শিপড',
  'Out for Delivery': 'ডেলিভারির পথে',
  Delivered: 'ডেলিভারি সম্পন্ন',
  Cancelled: 'বাতিল',
}

const statusStyles = {
  Pending: 'bg-yellow-100 text-yellow-800',
  Confirmed: 'bg-blue-100 text-blue-800',
  Packed: 'bg-purple-100 text-purple-800',
  Shipped: 'bg-indigo-100 text-indigo-800',
  'Out for Delivery': 'bg-orange-100 text-orange-800',
  Delivered: 'bg-green-100 text-green-800',
  Cancelled: 'bg-red-100 text-red-800',
}

const formatDate = (value, withTime = false) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return withTime
    ? date.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : date.toLocaleDateString('en-GB')
}

// Delivery address as the customer typed it: the street line plus thana/upazila.
// District and division are shown separately so the row does not repeat them.
const orderAddress = (order) => {
  const address = order?.shippingAddress || {}
  return [address.address, address.upazila, address.postalCode]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ')
}

const orderPlace = (order) => {
  const address = order?.shippingAddress || {}
  return [address.district, address.division, address.city]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ')
}

const itemLabel = (item) => {
  const bits = []
  if (item?.size) bits.push(`সাইজ: ${item.size}`)
  if (item?.color) bits.push(`কালার: ${item.color}`)
  return bits.join(' · ')
}

const AdminUsers = () => {
  const { orders } = useAuth()
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState(null)

  // Customers are built from orders (guests included), grouped by phone
  // number, and every order of the customer is kept so the row can show the
  // full delivery address and the order history behind the totals.
  const customers = useMemo(() => {
    const byKey = new Map()
    orders.forEach((order) => {
      const phone = String(
        order.shippingAddress?.phone || order.phone || order.userPhone || ''
      ).trim()
      const email = String(order.userEmail || '').trim()
      const name =
        order.shippingAddress?.fullName || order.userName || (email ? email.split('@')[0] : '')
      const key = phone || email || name || `order-${order.id}`
      const existing = byKey.get(key) || {
        key,
        name: name || 'Guest',
        phone: phone || '',
        email: email || '',
        orders: [],
        total: 0,
      }
      existing.name = existing.name === 'Guest' && name ? name : existing.name
      existing.phone = existing.phone || phone
      existing.email = existing.email || email
      existing.orders.push(order)
      if (order.status !== 'Cancelled') existing.total += Number(order.total) || 0
      byKey.set(key, existing)
    })

    return [...byKey.values()]
      .map((customer) => {
        const sorted = [...customer.orders].sort((a, b) => {
          const da = new Date(a.createdAt || 0).getTime() || 0
          const db = new Date(b.createdAt || 0).getTime() || 0
          return db - da
        })
        const latest = sorted[0] || null
        return {
          ...customer,
          orders: sorted,
          count: sorted.length,
          lastOrder: latest?.createdAt || null,
          address: orderAddress(latest),
          place: orderPlace(latest),
        }
      })
      .sort(
        (a, b) => (new Date(b.lastOrder || 0).getTime() || 0) - (new Date(a.lastOrder || 0).getTime() || 0)
      )
  }, [orders])

  const totals = useMemo(() => {
    const paidOrders = orders.filter((order) => order.status !== 'Cancelled')
    return {
      customers: customers.length,
      orders: orders.length,
      sales: paidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0),
    }
  }, [customers, orders])

  const needle = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!needle) return customers
    return customers.filter((customer) =>
      [customer.name, customer.phone, customer.email, customer.address, customer.place]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    )
  }, [customers, needle])

  const stats = [
    { label: 'মোট কাস্টমার', value: totals.customers.toLocaleString('en-US'), icon: Users, tone: 'bg-orange-50 text-[#EF4A23] ring-orange-100' },
    { label: 'মোট অর্ডার', value: totals.orders.toLocaleString('en-US'), icon: ShoppingBag, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
    { label: 'মোট বিক্রয়', value: `৳${totals.sales.toLocaleString('en-US')}`, icon: Wallet, tone: 'bg-emerald-50 text-emerald-600 ring-emerald-100' },
  ]

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#EF4A23] ring-1 ring-orange-100">
            <Users size={22} />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">কাস্টমার</h1>
            <p className="mt-0.5 text-sm text-gray-500">
              অর্ডার থেকে তৈরি কাস্টমার তালিকা — ফোন নম্বর অনুযায়ী একসাথে দেখানো হচ্ছে।
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="নাম, মোবাইল বা ঠিকানা খুঁজুন"
            aria-label="নাম, মোবাইল বা ঠিকানা খুঁজুন"
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-orange-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="সার্চ মুছুন"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <div
              key={stat.label}
              className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm"
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ${stat.tone}`}>
                <Icon size={17} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">{stat.label}</p>
                <p className="truncate text-lg font-bold text-gray-900">{stat.value}</p>
              </div>
            </div>
          )
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">নাম</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">মোবাইল</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">ঠিকানা</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">অর্ডার</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">মোট খরচ</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">শেষ অর্ডার</th>
                <th className="px-5 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-500">বিস্তারিত</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filtered.map((customer) => {
                const isOpen = openKey === customer.key
                return (
                  <Fragment key={customer.key}>
                    <tr
                      className={`align-top transition-colors ${isOpen ? 'bg-orange-50/40' : 'hover:bg-gray-50'}`}
                    >
                      <td className="px-5 py-4">
                        <p className="font-medium text-gray-900">
                          {customer.name === 'Guest' ? 'অতিথি' : customer.name}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500">{customer.email || '—'}</p>
                      </td>
                      <td className="px-5 py-4 text-gray-700">
                        {customer.phone ? (
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <Phone size={13} className="text-gray-400" />
                            {customer.phone}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="max-w-[20rem] px-5 py-4 text-sm text-gray-600">
                        <p className="line-clamp-2">
                          {customer.address || <span className="text-gray-400">ঠিকানা দেওয়া হয়নি</span>}
                        </p>
                        {customer.place && (
                          <p className="mt-0.5 text-[11px] font-medium text-gray-500">{customer.place}</p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-gray-100 px-2 text-xs font-semibold text-gray-700">
                          {customer.count}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 font-semibold text-gray-900">
                        ৳{customer.total.toLocaleString('en-US')}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                        {formatDate(customer.lastOrder)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setOpenKey(isOpen ? null : customer.key)}
                          aria-expanded={isOpen}
                          aria-label={isOpen ? 'বিস্তারিত লুকান' : 'বিস্তারিত দেখুন'}
                          title={isOpen ? 'বিস্তারিত লুকান' : 'বিস্তারিত দেখুন'}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                            isOpen
                              ? 'border-[#EF4A23] bg-white text-[#EF4A23]'
                              : 'border-gray-300 bg-white text-gray-700 hover:border-gray-900'
                          }`}
                        >
                          <span className="hidden sm:inline">{isOpen ? 'লুকান' : 'দেখুন'}</span>
                          <ChevronDown
                            size={15}
                            className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-gray-50/70">
                        <td colSpan={7} className="px-5 py-5">
                          <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
                            <section className="rounded-xl border border-gray-200 bg-white p-4">
                              <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                                <MapPin size={15} className="text-[#EF4A23]" />
                                ডেলিভারি ঠিকানা
                              </p>
                              <div className="mt-2 space-y-1 text-sm text-gray-700">
                                <p className="font-medium text-gray-900">
                                  {customer.name === 'Guest' ? 'অতিথি' : customer.name}
                                </p>
                                {customer.phone && <p>{customer.phone}</p>}
                                <p className="leading-relaxed">
                                  {customer.address || 'ঠিকানা দেওয়া হয়নি'}
                                </p>
                                {customer.place && (
                                  <p className="text-gray-500">{customer.place}</p>
                                )}
                              </div>
                              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-100 pt-2 text-[11px] text-gray-500">
                                <span>
                                  শেষ অর্ডার:{' '}
                                  <b className="text-gray-700">{formatDate(customer.lastOrder, true)}</b>
                                </span>
                                <span>
                                  মোট খরচ: <b className="text-gray-700">৳{customer.total.toLocaleString('en-US')}</b>
                                </span>
                              </div>
                            </section>

                            <section className="min-w-0">
                              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                                <ShoppingBag size={15} className="text-[#EF4A23]" />
                                অর্ডারের বিস্তারিত
                                <span className="text-xs font-normal text-gray-500">
                                  {`(${customer.count}টি)`}
                                </span>
                              </p>
                              <div className="space-y-2">
                                {customer.orders.map((order) => (
                                  <div
                                    key={order.id}
                                    className="rounded-xl border border-gray-200 bg-white p-3"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-semibold text-gray-900">#{order.id}</span>
                                        <span className="text-xs text-gray-500">
                                          {formatDate(order.createdAt, true)}
                                        </span>
                                      </div>
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                          statusStyles[order.status] || 'bg-gray-100 text-gray-800'
                                        }`}
                                      >
                                        {statusLabels[order.status] || order.status || '—'}
                                      </span>
                                    </div>
                                    <ul className="mt-2 space-y-1">
                                      {(order.items || []).map((item, index) => {
                                        const detail = itemLabel(item)
                                        return (
                                          <li
                                            key={`${item.id ?? index}-${item.size || ''}-${item.color || ''}`}
                                            className="flex items-start justify-between gap-3 text-[13px] text-gray-700"
                                          >
                                            <span className="min-w-0">
                                              {item.name || 'পণ্য'}
                                              {detail && (
                                                <span className="block text-[11px] text-gray-500">{detail}</span>
                                              )}
                                            </span>
                                            <span className="shrink-0 text-gray-500">
                                              ×{item.quantity || 1} · ৳
                                              {((Number(item.price) || 0) * (item.quantity || 1)).toLocaleString('en-US')}
                                            </span>
                                          </li>
                                        )
                                      })}
                                      {(!order.items || order.items.length === 0) && (
                                        <li className="text-[12px] text-gray-400">পণ্যের তথ্য নেই</li>
                                      )}
                                    </ul>
                                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2 text-[11px] text-gray-500">
                                      <span>
                                        ডেলিভারি: ৳{(Number(order.deliveryCharge) || 0).toLocaleString('en-US')}
                                        {order.paymentMethod ? ` · ${order.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি' : String(order.paymentMethod).toUpperCase()}` : ''}
                                      </span>
                                      <span className="text-sm font-semibold text-gray-900">
                                        মোট ৳{(Number(order.total) || 0).toLocaleString('en-US')}
                                      </span>
                                    </div>
                                    {order.shippingAddress?.address &&
                                      `${orderAddress(order)} ${orderPlace(order)}`.trim() !==
                                        `${customer.address} ${customer.place}`.trim() && (
                                        <p className="mt-1 text-[11px] text-gray-500">
                                          এই অর্ডারের ঠিকানা: {orderAddress(order)}
                                          {orderPlace(order) ? `, ${orderPlace(order)}` : ''}
                                        </p>
                                      )}
                                  </div>
                                ))}
                              </div>
                            </section>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>

        {customers.length === 0 && (
          <div className="py-12 text-center">
            <p className="font-medium text-gray-700">এখনো কোনো কাস্টমার নেই</p>
            <p className="mt-1 text-sm text-gray-500">প্রথম অর্ডার এলে এখানে কাস্টমার দেখা যাবে।</p>
          </div>
        )}
        {customers.length > 0 && filtered.length === 0 && (
          <div className="py-10 text-center">
            <p className="font-medium text-gray-700">কোনো কাস্টমার পাওয়া যায়নি</p>
            <p className="mt-1 text-sm text-gray-500">অন্য নাম, মোবাইল বা ঠিকানা লিখে খুঁজুন।</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default AdminUsers
