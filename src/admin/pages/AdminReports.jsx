import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useProducts } from '../../context/ProductsContext'
import { BarChart3, TrendingUp, Users, Package, Trophy, RotateCcw } from 'lucide-react'
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminSectionHeader,
  AdminStatCard,
} from '../../components/admin/AdminUI'
import AdminDateFilter from '../../components/admin/AdminDateFilter'
import { formatTaka } from '../constants/orderStatus'
import { useAdminLang } from '../i18n/AdminLanguage'
import { createDateRange, inDateRange } from '../../utils/dateRange'
import { completedRefundTotal, flattenReturns, orderNetTotal } from '../../utils/returns'

const AdminReports = () => {
  const { orders } = useAuth()
  const { products } = useProducts()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)
  const [dateRange, setDateRange] = useState(() => createDateRange('today'))

  const { totalRevenue, refundedTotal, returnsCount, bestSelling, topCustomers, customerCount, orderCount } = useMemo(() => {
    const rangeOrders = orders.filter((order) =>
      inDateRange(order?.createdAt || order?.created_at, dateRange)
    )
    const paidOrders = rangeOrders.filter((o) => o.status !== 'Cancelled')
    const deliveredOrders = rangeOrders.filter((o) => o.status === 'Delivered')
    // Completed refunds are subtracted so revenue reflects money actually kept.
    const revenue = deliveredOrders.reduce((sum, o) => sum + orderNetTotal(o), 0)
    const refundedTotal = rangeOrders.reduce((sum, o) => sum + completedRefundTotal(o), 0)
    const returnsCount = flattenReturns(rangeOrders).length

    // Best selling products
    const productSales = {}
    paidOrders.forEach((order) => {
      ;(order.items || []).forEach((item) => {
        const key = item.id || item.name
        if (!productSales[key]) {
          productSales[key] = { name: item.name, quantity: 0, revenue: 0 }
        }
        productSales[key].quantity += item.quantity || 1
        productSales[key].revenue += (Number(item.price) || 0) * (item.quantity || 1)
      })
    })

    // Customer insights (phone-based, so guest orders count too)
    const ordersByCustomer = {}
    paidOrders.forEach((order) => {
      const key =
        order.shippingAddress?.phone ||
        order.phone ||
        order.userEmail ||
        order.userId ||
        `order-${order.id}`
      if (!ordersByCustomer[key]) {
        ordersByCustomer[key] = {
          name:
            order.shippingAddress?.fullName ||
            order.userName ||
            order.shippingAddress?.phone ||
            'Guest',
          count: 0,
          total: 0,
        }
      }
      ordersByCustomer[key].count += 1
      ordersByCustomer[key].total += Number(order.total) || 0
    })

    return {
      totalRevenue: revenue,
      refundedTotal,
      returnsCount,
      bestSelling: Object.values(productSales)
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 10),
      topCustomers: Object.values(ordersByCustomer)
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      customerCount: Object.keys(ordersByCustomer).length,
      orderCount: rangeOrders.length,
    }
  }, [orders, dateRange])

  const stats = [
    {
      label: tx('ডেলিভারি হওয়া আয়', 'Delivered revenue'),
      value: formatTaka(totalRevenue),
      icon: TrendingUp,
      tone: 'green',
      hint: tx('রিফান্ড বাদে', 'Net of refunds'),
    },
    {
      label: tx('রিটার্ন / রিফান্ড', 'Returns / refunds'),
      value: formatTaka(refundedTotal),
      icon: RotateCcw,
      tone: 'amber',
      hint: `${returnsCount} ${tx('টি অনুরোধ', 'requests')}`,
    },
    {
      label: 'মোট অর্ডার',
      value: orderCount.toLocaleString('en-US'),
      icon: BarChart3,
      tone: 'blue',
    },
    {
      label: 'কাস্টমার',
      value: customerCount.toLocaleString('en-US'),
      icon: Users,
      tone: 'purple',
    },
    { label: 'পণ্য', value: products.length.toLocaleString('en-US'), icon: Package, tone: 'brand' },
  ]

  return (
    <div>
      <AdminPageHeader
        icon={BarChart3}
        title="রিপোর্ট ও বিশ্লেষণ"
        description={tx(
          'আয়, সর্বাধিক বিক্রিত পণ্য ও শীর্ষ কাস্টমারদের এক নজরে দেখুন',
          'See revenue, best-selling products and top customers at a glance'
        )}
        actions={<AdminDateFilter value={dateRange} onChange={setDateRange} />}
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {stats.map((stat) => (
          <AdminStatCard
            key={stat.label}
            icon={stat.icon}
            label={stat.label}
            value={stat.value}
            hint={stat.hint}
            tone={stat.tone}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <AdminPanel className="overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-4">
            <AdminSectionHeader
              title="সর্বাধিক বিক্রিত পণ্য"
              description={tx(
                'নির্বাচিত সময়ের বাতিল ছাড়া অর্ডার থেকে হিসাব করা হয়েছে',
                'Calculated from non-cancelled orders in the selected period'
              )}
            />
          </div>
          {bestSelling.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {bestSelling.map((product, idx) => (
                <div key={`${product.name}-${idx}`} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700 ring-1 ring-blue-100">
                    {idx + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-gray-900" data-no-i18n>{product.name}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{`${product.quantity.toLocaleString('en-US')} টি বিক্রি`}</p>
                    </div>
                    <p className="shrink-0 whitespace-nowrap text-sm font-semibold text-gray-900">
                      {formatTaka(product.revenue)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <AdminEmptyState
              icon={Package}
              title="এখনো কোনো তথ্য নেই"
              description="বিক্রি হলে সর্বাধিক বিক্রিত পণ্যের তালিকা এখানে দেখা যাবে।"
            />
          )}
        </AdminPanel>

        <AdminPanel className="overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-4">
            <AdminSectionHeader
              title="শীর্ষ কাস্টমার"
              description={tx(
                'নির্বাচিত সময়ের অর্ডারের সংখ্যা অনুযায়ী সাজানো',
                'Sorted by the number of orders in the selected period'
              )}
            />
          </div>
          {topCustomers.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {topCustomers.map((customer, idx) => (
                <div key={`${customer.name}-${idx}`} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-50 text-xs font-bold text-purple-700 ring-1 ring-purple-100">
                    {idx + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-gray-900" data-no-i18n>
                        {customer.name === 'Guest' ? 'অতিথি' : customer.name}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">{`${customer.count.toLocaleString('en-US')} টি অর্ডার`}</p>
                    </div>
                    <p className="shrink-0 whitespace-nowrap text-sm font-semibold text-gray-900">
                      {formatTaka(customer.total)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <AdminEmptyState
              icon={Trophy}
              title="এখনো কোনো তথ্য নেই"
              description="অর্ডার এলে শীর্ষ কাস্টমারদের তালিকা এখানে দেখা যাবে।"
            />
          )}
        </AdminPanel>
      </div>
    </div>
  )
}

export default AdminReports
