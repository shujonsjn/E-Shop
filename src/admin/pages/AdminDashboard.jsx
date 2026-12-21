import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, LayoutDashboard, Package, ShoppingBag, Users, Wallet } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProducts } from '../../context/ProductsContext'
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  formatTaka,
} from '../constants/orderStatus'
import { AdminEmptyState, AdminPageHeader, AdminPanel, AdminStatCard } from '../../components/admin/AdminUI'

// Counts a dashboard figure up from zero once, so the panel feels alive without
// a heavy animation library. Visitors who prefer reduced motion see the final
// number immediately.
const AnimatedNumber = ({ value, prefix = '' }) => {
  const target = Number(value)
  const finite = Number.isFinite(target)
  const [shown, setShown] = useState(0)

  useEffect(() => {
    if (!finite) return undefined
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reduce) {
      setShown(target)
      return undefined
    }
    let frame = 0
    const start = performance.now()
    const duration = 650
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setShown(Math.round(target * eased))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, finite])

  if (!finite) return <>{value}</>
  return <>{`${prefix}${shown.toLocaleString('en-US')}`}</>
}

const formatDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const AdminDashboard = () => {
  const { orders } = useAuth()
  const { products } = useProducts()

  // Cancelled orders are not sales. Only count the rest for revenue, and derive
  // customer count from those orders (the local `users` list is device-only and
  // would always show 0 on a fresh admin browser).
  const paidOrders = orders.filter((o) => o.status !== 'Cancelled')
  const totalRevenue = paidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0)
  const customers = new Set(
    paidOrders
      .map((o) => String(o.shippingAddress?.phone || o.phone || o.userEmail || o.userId || ''))
      .filter(Boolean)
  ).size
  const recentOrders = [...orders]
    .sort(
      (a, b) =>
        (new Date(b.createdAt || b.created_at || 0).getTime() || 0) -
        (new Date(a.createdAt || a.created_at || 0).getTime() || 0)
    )
    .slice(0, 5)
  const statusCounts = ORDER_STATUSES.reduce((counts, status) => {
    counts[status] = orders.filter((order) => order.status === status).length
    return counts
  }, {})

  const stats = [
    {
      title: 'মোট অর্ডার',
      value: <AnimatedNumber value={orders.length} />,
      icon: ShoppingBag,
      tone: 'brand',
    },
    {
      title: 'মোট বিক্রয়',
      value: <AnimatedNumber value={totalRevenue} prefix="৳" />,
      icon: Wallet,
      tone: 'green',
    },
    {
      title: 'কাস্টমার',
      value: <AnimatedNumber value={customers} />,
      icon: Users,
      tone: 'blue',
    },
    {
      title: 'মোট পণ্য',
      value: <AnimatedNumber value={products.length} />,
      icon: Package,
      tone: 'purple',
    },
  ]

  return (
    <div>
      <AdminPageHeader
        icon={LayoutDashboard}
        title="ড্যাশবোর্ড"
        description="আপনার স্টোরের সারসংক্ষেপ"
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <AdminStatCard
            key={stat.title}
            icon={stat.icon}
            label={stat.title}
            value={stat.value}
            tone={stat.tone}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <AdminPanel className="overflow-hidden xl:col-span-3">
          <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
            <h2 className="text-base font-semibold text-gray-900 sm:text-lg">সাম্প্রতিক অর্ডার</h2>
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1 text-sm font-medium text-[#EF4A23] transition hover:text-[#b83212]"
            >
              সব অর্ডার দেখুন
              <ArrowRight size={15} />
            </Link>
          </div>
          {recentOrders.length > 0 ? (
            <ul className="divide-y divide-gray-100">
              {recentOrders.map((order) => (
                <li key={order.id}>
                  <Link
                    to="/admin/orders"
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-orange-50/40"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900">#{order.id}</p>
                      <p className="mt-0.5 truncate text-sm text-gray-500">
                        {order.userName || order.shippingAddress?.fullName || 'অতিথি'}
                        <span className="mx-1.5 text-gray-300">·</span>
                        {formatDate(order.createdAt || order.created_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <p className="font-semibold text-gray-900">{formatTaka(order.total)}</p>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                          ORDER_STATUS_STYLES[order.status] || 'bg-gray-50 text-gray-700 ring-gray-200'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status] || order.status}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState
              icon={ShoppingBag}
              title="এখনো কোনো অর্ডার নেই"
              description="নতুন অর্ডার এলে এখানেই সবচেয়ে আগে দেখা যাবে।"
            />
          )}
        </AdminPanel>

        <AdminPanel className="overflow-hidden xl:col-span-2">
          <div className="border-b border-gray-100 px-5 py-4">
            <h2 className="text-base font-semibold text-gray-900 sm:text-lg">অর্ডারের অবস্থা</h2>
            <p className="mt-0.5 text-sm text-gray-500">সব অর্ডারের বর্তমান অবস্থা এক নজরে</p>
          </div>
          <ul className="divide-y divide-gray-100 px-5">
            {ORDER_STATUSES.map((status) => (
              <li key={status} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2.5 text-sm text-gray-700">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      ORDER_STATUS_STYLES[status]?.split(' ')[0] || 'bg-gray-200'
                    }`}
                  />
                  <span className="truncate">{ORDER_STATUS_LABELS[status]}</span>
                </span>
                <span
                  className={`inline-flex min-w-8 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${
                    ORDER_STATUS_STYLES[status] || 'bg-gray-50 text-gray-700 ring-gray-200'
                  }`}
                >
                  {statusCounts[status]}
                </span>
              </li>
            ))}
          </ul>
        </AdminPanel>
      </div>
    </div>
  )
}

export default AdminDashboard
