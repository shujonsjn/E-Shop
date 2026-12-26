import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  LayoutDashboard,
  Package,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProducts } from '../../context/ProductsContext'
import { useSettings } from '../../context/SettingsContext'
import { useAdminLang } from '../i18n/AdminLanguage'
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  formatTaka,
} from '../constants/orderStatus'
import AdminDateFilter from '../../components/admin/AdminDateFilter'
import { AdminEmptyState, AdminPageHeader, AdminPanel, AdminStatCard } from '../../components/admin/AdminUI'
import { createDateRange, inDateRange } from '../../utils/dateRange'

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
  const { settings } = useSettings()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)
  const [dateRange, setDateRange] = useState(() => createDateRange('today'))
  const isToday = dateRange.preset === 'today'

  const rangeOrders = orders.filter((order) =>
    inDateRange(order?.createdAt || order?.created_at, dateRange)
  )
  const reportPaidOrders = rangeOrders.filter((order) => order?.status !== 'Cancelled')
  const reportSales = reportPaidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0)
  const expenses = Array.isArray(settings?.expenses) ? settings.expenses : []
  const reportExpenseRows = expenses.filter((expense) =>
    inDateRange(expense?.date || expense?.createdAt, dateRange)
  )
  const reportExpenses = reportExpenseRows.reduce(
    (sum, expense) => sum + (Number(expense.amount) || 0),
    0
  )
  const reportProfit = reportSales - reportExpenses
  const reportDelivered = rangeOrders.filter((order) => order?.status === 'Delivered').length
  const reportPending = rangeOrders.filter((order) => order?.status === 'Pending').length
  const reportCustomers = new Set(
    reportPaidOrders
      .map((order) =>
        String(
          order?.shippingAddress?.phone ||
            order?.phone ||
            order?.userEmail ||
            order?.userId ||
            ''
        )
      )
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
      title: tx('মোট অর্ডার', 'Total Orders'),
      value: <AnimatedNumber value={rangeOrders.length} />,
      hint: tx('নির্বাচিত সময়ে', 'In selected period'),
      icon: ShoppingBag,
      tone: 'brand',
    },
    {
      title: tx('মোট বিক্রয়', 'Total Sales'),
      value: <AnimatedNumber value={reportSales} prefix="৳" />,
      hint: tx('বাতিল ছাড়া', 'Excluding cancelled'),
      icon: Wallet,
      tone: 'green',
    },
    {
      title: tx('কাস্টমার', 'Customers'),
      value: <AnimatedNumber value={reportCustomers} />,
      hint: tx('বাতিল ছাড়া অর্ডার থেকে', 'From non-cancelled orders'),
      icon: Users,
      tone: 'blue',
    },
    {
      title: tx('মোট পণ্য', 'Total Products'),
      value: <AnimatedNumber value={products.length} />,
      hint: tx('ক্যাটালগে মোট', 'In catalog'),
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
        actions={<AdminDateFilter value={dateRange} onChange={setDateRange} />}
      />

      {/* Selected-period report summary — defaults to Today */}
      <section className="mb-6 overflow-hidden rounded-2xl border border-orange-100 bg-gradient-to-br from-orange-50/70 via-white to-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100/70 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#EF4A23] shadow-sm ring-1 ring-orange-100">
              <CalendarDays size={19} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-gray-900 sm:text-lg">
                {isToday
                  ? tx('আজকের সারসংক্ষেপ', "Today's Summary")
                  : tx('রিপোর্ট সারসংক্ষেপ', 'Report Summary')}
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                {isToday
                  ? tx(
                      'আজকের অর্ডার, বিক্রয়, খরচ ও মুনাফা এক নজরে',
                      'Today’s orders, sales, expenses and profit at a glance'
                    )
                  : tx(
                      'নির্বাচিত সময়ের অর্ডার, বিক্রয়, খরচ ও মুনাফা এক নজরে',
                      'Orders, sales, expenses and profit for the selected period'
                    )}
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4">
          <AdminStatCard
            icon={ShoppingBag}
            tone="brand"
            label={isToday ? tx('আজকের অর্ডার', "Today's Orders") : tx('অর্ডার', 'Orders')}
            value={<AnimatedNumber value={rangeOrders.length} />}
            hint={`${reportDelivered} ${tx('ডেলিভারি সম্পন্ন', 'Delivered')} · ${reportPending} ${tx('অপেক্ষমাণ', 'Pending')}`}
          />
          <AdminStatCard
            icon={Wallet}
            tone="green"
            label={isToday ? tx('আজকের বিক্রয়', "Today's Sales") : tx('বিক্রয়', 'Sales')}
            value={formatTaka(reportSales)}
            hint={`${reportPaidOrders.length} ${tx('টি বৈধ অর্ডার', 'valid orders')}`}
          />
          <AdminStatCard
            icon={Receipt}
            tone="amber"
            label={isToday ? tx('আজকের খরচ', "Today's Expenses") : tx('খরচ', 'Expenses')}
            value={formatTaka(reportExpenses)}
            hint={`${reportExpenseRows.length} ${tx('টি রেকর্ড', 'records')}`}
          />
          <AdminStatCard
            icon={TrendingUp}
            tone={reportProfit >= 0 ? 'green' : 'brand'}
            label={isToday ? tx('আজকের মুনাফা', "Today's Profit") : tx('মুনাফা', 'Profit')}
            value={formatTaka(reportProfit)}
            hint={tx('আয় − খরচ', 'Revenue − expenses')}
          />
        </div>
      </section>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <AdminStatCard
            key={stat.title}
            icon={stat.icon}
            label={stat.title}
            value={stat.value}
            hint={stat.hint}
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
