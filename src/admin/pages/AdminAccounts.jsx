import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { useAdminLang } from '../i18n/AdminLanguage'
import {
  Plus,
  Trash2,
  Pencil,
  Search,
  TrendingUp,
  Wallet,
  PiggyBank,
  Receipt,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'

// Stored values stay English; only the labels are shown in the chosen language.
const expenseCategories = [
  { value: 'Purchase', bn: 'পণ্য কেনা', en: 'Purchase' },
  { value: 'Delivery', bn: 'ডেলিভারি', en: 'Delivery' },
  { value: 'Rent', bn: 'ভাড়া', en: 'Rent' },
  { value: 'Salary', bn: 'বেতন', en: 'Salary' },
  { value: 'Utilities', bn: 'ইউটিলিটি', en: 'Utilities' },
  { value: 'Marketing', bn: 'মার্কেটিং', en: 'Marketing' },
  { value: 'Packaging', bn: 'প্যাকেজিং', en: 'Packaging' },
  { value: 'Other', bn: 'অন্যান্য', en: 'Other' },
]

const investmentTypes = [
  { value: 'Capital', bn: 'মূলধন', en: 'Capital' },
  { value: 'Inventory', bn: 'পণ্য স্টক', en: 'Inventory' },
  { value: 'Equipment', bn: 'সরঞ্জাম', en: 'Equipment' },
  { value: 'Marketing', bn: 'মার্কেটিং', en: 'Marketing' },
  { value: 'Other', bn: 'অন্যান্য', en: 'Other' },
]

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

const methodFallback = {
  cod: { bn: 'ক্যাশ অন ডেলিভারি', en: 'Cash on Delivery' },
  bkash: { bn: 'বিকাশ', en: 'bKash' },
  nagad: { bn: 'নগদ', en: 'Nagad' },
  rocket: { bn: 'রকেট', en: 'Rocket' },
  card: { bn: 'কার্ড', en: 'Card' },
}

const periods = [
  { value: 'all', bn: 'সব সময়', en: 'All time' },
  { value: 'thisMonth', bn: 'এই মাস', en: 'This month' },
  { value: '30d', bn: 'শেষ ৩০ দিন', en: 'Last 30 days' },
  { value: '7d', bn: 'শেষ ৭ দিন', en: 'Last 7 days' },
  { value: 'today', bn: 'আজ', en: 'Today' },
]

const todayStr = () => {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10)
}

const toDate = (value) => {
  if (!value) return null
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const inPeriod = (value, period) => {
  if (period === 'all') return true
  const date = toDate(value)
  if (!date) return false
  const now = new Date()
  if (period === 'today') return date.toDateString() === now.toDateString()
  if (period === '7d') {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - 6)
    return date >= start && date <= now
  }
  if (period === '30d') {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - 29)
    return date >= start && date <= now
  }
  if (period === 'thisMonth') {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()
  }
  return true
}

const formatMoney = (value) => {
  const amount = Number(value) || 0
  return `৳${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
}

const formatDate = (value, isEn) => {
  if (!value) return '—'
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = toDate(value)
  if (!date) return String(value)
  return date.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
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

const emptyExpenseForm = () => ({
  title: '',
  amount: '',
  category: '',
  date: todayStr(),
  reference: '',
  note: '',
})

const emptyInvestmentForm = () => ({
  title: '',
  amount: '',
  type: '',
  date: todayStr(),
  source: '',
  note: '',
})

const AdminAccounts = () => {
  const { orders } = useAuth()
  const {
    settings,
    saveSettingsNow,
    addExpense,
    updateExpense,
    deleteExpense,
    addInvestment,
    updateInvestment,
    deleteInvestment,
  } = useSettings()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)

  const [activeTab, setActiveTab] = useState('income')
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const [expenseModal, setExpenseModal] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState(null)
  const [expenseForm, setExpenseForm] = useState(emptyExpenseForm)

  const [investmentModal, setInvestmentModal] = useState(false)
  const [editingInvestmentId, setEditingInvestmentId] = useState(null)
  const [investmentForm, setInvestmentForm] = useState(emptyInvestmentForm)

  const allOrders = Array.isArray(orders) ? orders : []
  // Cancelled orders never earned money, so they are excluded from revenue and profit.
  const paidOrders = useMemo(
    () => allOrders.filter((order) => order?.status !== 'Cancelled'),
    [allOrders]
  )
  const expenses = Array.isArray(settings.expenses) ? settings.expenses : []
  const investments = Array.isArray(settings.investments) ? settings.investments : []

  const totalRevenue = paidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0)
  const totalExpenses = expenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  const totalInvestments = investments.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const netProfit = totalRevenue - totalExpenses

  const expenseCategoryLabel = (value) => {
    const found = expenseCategories.find((item) => item.value === value)
    return found ? (isEn ? found.en : found.bn) : value || '—'
  }

  const investmentTypeLabel = (value) => {
    const found = investmentTypes.find((item) => item.value === value)
    return found ? (isEn ? found.en : found.bn) : value || '—'
  }

  const statusLabel = (value) => {
    const found = statusLabels[value]
    return found ? (isEn ? found.en : found.bn) : value || '—'
  }

  const methodLabel = (order) => {
    const key = String(order?.paymentMethod || '').toLowerCase()
    const configured = settings.paymentMethods?.[key]
    const fallback = methodFallback[key]
    if (isEn) return configured?.name || fallback?.en || key || '—'
    return configured?.name_bn || configured?.name || fallback?.bn || key || '—'
  }

  const customerName = (order) =>
    order?.shippingAddress?.fullName ||
    order?.userName ||
    order?.fullName ||
    tx('অতিথি', 'Guest')

  const customerPhone = (order) =>
    order?.phone || order?.shippingAddress?.phone || order?.userPhone || '—'

  const orderNarration = (order) => {
    const items = Array.isArray(order?.items) ? order.items : []
    const names = items
      .slice(0, 3)
      .map((item) => `${item.name || tx('পণ্য', 'Product')}${Number(item.quantity) > 1 ? ` ×${item.quantity}` : ''}`)
    const itemsText = names.join(', ') + (items.length > 3 ? ` +${items.length - 3}` : '')
    const notes = []
    if (order?.orderNotes) notes.push(`${tx('কাস্টমার নোট', 'Customer note')}: ${order.orderNotes}`)
    if (order?.adminNote) notes.push(`${tx('ইনভয়েস নোট', 'Invoice note')}: ${order.adminNote}`)
    if (Number(order?.manualDiscount) > 0) {
      notes.push(
        `${tx('ম্যানুয়াল ছাড়', 'Manual discount')}: ${formatMoney(order.manualDiscount)}${
          order.manualDiscountReason ? ` (${order.manualDiscountReason})` : ''
        }`
      )
    }
    return { itemsText, notes }
  }

  const query = search.trim().toLowerCase()
  const matchesQuery = (parts) =>
    !query || parts.filter(Boolean).join(' ').toLowerCase().includes(query)

  const filteredOrders = useMemo(() => {
    return allOrders
      .filter((order) => inPeriod(order?.createdAt || order?.created_at, period))
      .filter((order) => statusFilter === 'all' || order?.status === statusFilter)
      .filter((order) => {
        if (!query) return true
        const details = order?.paymentDetails || {}
        const items = Array.isArray(order?.items)
          ? order.items.map((item) => item?.name).join(' ')
          : ''
        return matchesQuery([
          order?.id,
          order?.status,
          order?.paymentMethod,
          methodLabel(order),
          details.senderNumber,
          details.transactionId,
          customerName(order),
          customerPhone(order),
          order?.userEmail,
          items,
          order?.orderNotes,
          order?.adminNote,
          order?.couponCode,
          order?.manualDiscountReason,
        ])
      })
      .sort((a, b) => (toDate(b?.createdAt || b?.created_at)?.getTime() || 0) - (toDate(a?.createdAt || a?.created_at)?.getTime() || 0))
  }, [allOrders, period, statusFilter, query, isEn, settings.paymentMethods])

  const filteredOrdersTotal = filteredOrders
    .filter((order) => order?.status !== 'Cancelled')
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0)

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((expense) => inPeriod(expense?.date || expense?.createdAt, period))
      .filter((expense) => {
        if (!query) return true
        return matchesQuery([
          expense?.title,
          expense?.note,
          expense?.reference,
          expense?.category,
          expenseCategoryLabel(expense?.category),
          expense?.amount,
          expense?.date,
        ])
      })
      .sort((a, b) => {
        const byDate = (toDate(b?.date || b?.createdAt)?.getTime() || 0) - (toDate(a?.date || a?.createdAt)?.getTime() || 0)
        return byDate || (Number(b?.id) || 0) - (Number(a?.id) || 0)
      })
  }, [expenses, period, query, isEn])

  const filteredExpensesTotal = filteredExpenses.reduce(
    (sum, expense) => sum + (Number(expense.amount) || 0),
    0
  )

  const filteredInvestments = useMemo(() => {
    return investments
      .filter((item) => inPeriod(item?.date || item?.createdAt, period))
      .filter((item) => {
        if (!query) return true
        return matchesQuery([
          item?.title,
          item?.note,
          item?.source,
          item?.reference,
          item?.type,
          investmentTypeLabel(item?.type),
          item?.amount,
          item?.date,
        ])
      })
      .sort((a, b) => {
        const byDate = (toDate(b?.date || b?.createdAt)?.getTime() || 0) - (toDate(a?.date || a?.createdAt)?.getTime() || 0)
        return byDate || (Number(b?.id) || 0) - (Number(a?.id) || 0)
      })
  }, [investments, period, query, isEn])

  const filteredInvestmentsTotal = filteredInvestments.reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0
  )

  const switchTab = (tab) => {
    setActiveTab(tab)
    setSearch('')
  }

  // ---------- Expense actions ----------
  const openAddExpense = () => {
    setEditingExpenseId(null)
    setExpenseForm(emptyExpenseForm())
    setExpenseModal(true)
  }

  const openEditExpense = (expense) => {
    setEditingExpenseId(expense.id)
    setExpenseForm({
      title: expense.title || '',
      amount: expense.amount !== undefined && expense.amount !== null ? String(expense.amount) : '',
      category: expense.category || '',
      date: expense.date || todayStr(),
      reference: expense.reference || '',
      note: expense.note || '',
    })
    setExpenseModal(true)
  }

  const handleExpenseSubmit = (event) => {
    event.preventDefault()
    const amount = Number(expenseForm.amount)
    if (!expenseForm.title.trim()) {
      toast.error(tx('খরচের শিরোনাম দিন', 'Enter an expense title'))
      return
    }
    if (!expenseForm.category) {
      toast.error(tx('খরচের ধরন বেছে নিন', 'Select an expense type'))
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(tx('সঠিক পরিমাণ দিন', 'Enter a valid amount'))
      return
    }
    if (!expenseForm.date) {
      toast.error(tx('তারিখ দিন', 'Select a date'))
      return
    }
    const payload = {
      title: expenseForm.title.trim(),
      amount,
      category: expenseForm.category,
      date: expenseForm.date,
      reference: expenseForm.reference.trim(),
      note: expenseForm.note.trim(),
    }
    if (editingExpenseId !== null) {
      updateExpense(editingExpenseId, payload)
      toast.success(tx('খরচ আপডেট হয়েছে — সেভ বাটনে চাপুন', 'Expense updated — press Save'))
    } else {
      addExpense(payload)
      toast.success(tx('খরচ যোগ হয়েছে — সেভ বাটনে চাপুন', 'Expense added — press Save'))
    }
    setExpenseModal(false)
    setEditingExpenseId(null)
    setExpenseForm(emptyExpenseForm())
  }

  const handleDeleteExpense = (expense) => {
    if (
      !window.confirm(
        tx(
          `“${expense.title}” খরচটি মুছবেন? সেভ বাটনে চাপলে স্থায়ী হবে।`,
          `Delete the expense “${expense.title}”? Press Save to make it permanent.`
        )
      )
    ) {
      return
    }
    deleteExpense(expense.id)
    toast.success(tx('খরচ মুছে ফেলা হয়েছে — সেভ বাটনে চাপুন', 'Expense removed — press Save'))
  }

  // ---------- Investment actions ----------
  const openAddInvestment = () => {
    setEditingInvestmentId(null)
    setInvestmentForm(emptyInvestmentForm())
    setInvestmentModal(true)
  }

  const openEditInvestment = (item) => {
    setEditingInvestmentId(item.id)
    setInvestmentForm({
      title: item.title || '',
      amount: item.amount !== undefined && item.amount !== null ? String(item.amount) : '',
      type: item.type || '',
      date: item.date || todayStr(),
      source: item.source || '',
      note: item.note || '',
    })
    setInvestmentModal(true)
  }

  const handleInvestmentSubmit = (event) => {
    event.preventDefault()
    const amount = Number(investmentForm.amount)
    if (!investmentForm.title.trim()) {
      toast.error(tx('বিনিয়োগের শিরোনাম দিন', 'Enter an investment title'))
      return
    }
    if (!investmentForm.type) {
      toast.error(tx('বিনিয়োগের ধরন বেছে নিন', 'Select an investment type'))
      return
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(tx('সঠিক পরিমাণ দিন', 'Enter a valid amount'))
      return
    }
    if (!investmentForm.date) {
      toast.error(tx('তারিখ দিন', 'Select a date'))
      return
    }
    const payload = {
      title: investmentForm.title.trim(),
      amount,
      type: investmentForm.type,
      date: investmentForm.date,
      source: investmentForm.source.trim(),
      note: investmentForm.note.trim(),
    }
    if (editingInvestmentId !== null) {
      updateInvestment(editingInvestmentId, payload)
      toast.success(tx('বিনিয়োগ আপডেট হয়েছে — সেভ বাটনে চাপুন', 'Investment updated — press Save'))
    } else {
      addInvestment(payload)
      toast.success(tx('বিনিয়োগ যোগ হয়েছে — সেভ বাটনে চাপুন', 'Investment added — press Save'))
    }
    setInvestmentModal(false)
    setEditingInvestmentId(null)
    setInvestmentForm(emptyInvestmentForm())
  }

  const handleDeleteInvestment = (item) => {
    if (
      !window.confirm(
        tx(
          `“${item.title}” বিনিয়োগটি মুছবেন? সেভ বাটনে চাপলে স্থায়ী হবে।`,
          `Delete the investment “${item.title}”? Press Save to make it permanent.`
        )
      )
    ) {
      return
    }
    deleteInvestment(item.id)
    toast.success(tx('বিনিয়োগ মুছে ফেলা হয়েছে — সেভ বাটনে চাপুন', 'Investment removed — press Save'))
  }

  const tabs = [
    { key: 'income', label: tx('আয় ও অর্ডার', 'Income & Orders'), count: allOrders.length },
    { key: 'expenses', label: tx('খরচ', 'Expenses'), count: expenses.length },
    { key: 'investments', label: tx('বিনিয়োগ', 'Investments'), count: investments.length },
  ]

  const inputClass =
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100'
  const labelClass = 'mb-1 block text-sm font-medium text-gray-700'

  return (
    <div className="pb-10">
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} className="mb-5" />

      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
          {tx('পেমেন্ট ও হিসাব', 'Payments & Accounts')}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          {tx(
            'অর্ডারের আয়, খরচ ও বিনিয়োগ এক জায়গায় দেখুন। প্রতিটি খরচের নোট ও প্রতিটি পেমেন্টের বিবরণ এখানে স্পষ্ট দেখা যাবে।',
            'See order income, expenses and investments in one place. Every expense note and payment detail is shown clearly here.'
          )}
        </p>
      </div>

      {/* Summary cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('মোট আয়', 'Total Revenue')}</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">{formatMoney(totalRevenue)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {tx('বাতিল অর্ডার বাদ দেওয়া হয়েছে', 'Cancelled orders excluded')} · {paidOrders.length}
                {tx('টি অর্ডার', ' orders')}
              </p>
            </div>
            <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <TrendingUp size={22} />
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('মোট খরচ', 'Total Expenses')}</p>
              <p className="mt-1 text-2xl font-bold text-red-600">{formatMoney(totalExpenses)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {expenses.length}
                {tx('টি খরচের রেকর্ড', ' expense records')}
              </p>
            </div>
            <span className="rounded-lg bg-red-50 p-2 text-red-600">
              <Receipt size={22} />
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('মোট বিনিয়োগ', 'Total Investment')}</p>
              <p className="mt-1 text-2xl font-bold text-blue-600">{formatMoney(totalInvestments)}</p>
              <p className="mt-1 text-xs text-gray-400">
                {investments.length}
                {tx('টি রেকর্ড', ' records')} · {tx('মুনাফার হিসাবে যোগ হয় না', 'Not added to profit')}
              </p>
            </div>
            <span className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <PiggyBank size={22} />
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-gray-500">{tx('নিট লাভ', 'Net Profit')}</p>
              <p
                className={`mt-1 text-2xl font-bold ${
                  netProfit >= 0 ? 'text-blue-600' : 'text-red-600'
                }`}
              >
                {formatMoney(netProfit)}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                {tx('আয় − খরচ', 'Revenue − expenses')}
              </p>
            </div>
            <span
              className={`rounded-lg p-2 ${
                netProfit >= 0 ? 'bg-blue-50 text-blue-600' : 'bg-red-50 text-red-600'
              }`}
            >
              <Wallet size={22} />
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-2 overflow-x-auto border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => switchTab(tab.key)}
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

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            size={17}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              activeTab === 'income'
                ? tx(
                    'অর্ডার আইডি, কাস্টমার, মোবাইল, ট্রানজেকশন আইডি খুঁজুন…',
                    'Search order ID, customer, mobile, transaction ID…'
                  )
                : activeTab === 'expenses'
                  ? tx(
                      'খরচের শিরোনাম, নোট, রেফারেন্স খুঁজুন…',
                      'Search expense title, note, reference…'
                    )
                  : tx(
                      'বিনিয়োগের শিরোনাম, উৎস, নোট খুঁজুন…',
                      'Search investment title, source, note…'
                    )
            }
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </div>
        <select
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          aria-label={tx('সময়কাল', 'Period')}
        >
          {periods.map((item) => (
            <option key={item.value} value={item.value}>
              {isEn ? item.en : item.bn}
            </option>
          ))}
        </select>
        {activeTab === 'income' && (
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            aria-label={tx('স্ট্যাটাস', 'Status')}
          >
            <option value="all">{tx('সব স্ট্যাটাস', 'All statuses')}</option>
            {Object.keys(statusLabels).map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* ---------- Income / Orders ---------- */}
      {activeTab === 'income' && (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-gray-600">
              {tx(
                `দেখানো হচ্ছে ${filteredOrders.length}টি অর্ডার`,
                `Showing ${filteredOrders.length} order${filteredOrders.length === 1 ? '' : 's'}`
              )}
            </p>
            <p className="font-medium text-gray-800">
              {tx('বাতিল বাদে মোট:', 'Total excluding cancelled:')}{' '}
              <span className="text-emerald-600">{formatMoney(filteredOrdersTotal)}</span>
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">{tx('অর্ডার', 'Order')}</th>
                    <th className="px-4 py-3">{tx('কাস্টমার', 'Customer')}</th>
                    <th className="px-4 py-3">{tx('পেমেন্ট ও রেফারেন্স', 'Payment & reference')}</th>
                    <th className="px-4 py-3">{tx('বিবরণ', 'Narration')}</th>
                    <th className="px-4 py-3 text-right">{tx('মোট', 'Total')}</th>
                    <th className="px-4 py-3">{tx('স্ট্যাটাস', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredOrders.map((order) => {
                    const narration = orderNarration(order)
                    const isCancelled = order?.status === 'Cancelled'
                    return (
                      <tr key={order.id} className={isCancelled ? 'bg-red-50/40' : 'hover:bg-gray-50/60'}>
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
                        <td className="px-4 py-3 align-top">
                          <p className="font-medium text-gray-900">{methodLabel(order)}</p>
                          {String(order?.paymentMethod || '').toLowerCase() !== 'cod' &&
                          order?.paymentDetails ? (
                            <div className="mt-1 space-y-0.5 text-xs text-gray-600">
                              <p>
                                {tx('প্রেরকের নম্বর:', 'Sender number:')}{' '}
                                <span className="font-medium text-gray-900">
                                  {order.paymentDetails.senderNumber || '—'}
                                </span>
                              </p>
                              <p>
                                {tx('ট্রানজেকশন আইডি:', 'Transaction ID:')}{' '}
                                <span className="font-medium text-gray-900">
                                  {order.paymentDetails.transactionId || '—'}
                                </span>
                              </p>
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-gray-400">
                              {String(order?.paymentMethod || '').toLowerCase() === 'cod'
                                ? tx('ডেলিভারির সময় নগদ গ্রহণ', 'Cash collected on delivery')
                                : tx('পেমেন্ট রেফারেন্স দেওয়া হয়নি', 'No payment reference provided')}
                            </p>
                          )}
                        </td>
                        <td className="max-w-sm px-4 py-3 align-top">
                          <p className="break-words text-gray-800">
                            {narration.itemsText || tx('পণ্যের তথ্য নেই', 'No item details')}
                          </p>
                          {narration.notes.map((note, index) => (
                            <p
                              key={index}
                              className="mt-1 whitespace-pre-wrap break-words text-xs text-gray-600"
                            >
                              {note}
                            </p>
                          ))}
                          {Number(order?.discount) > 0 && (
                            <p className="mt-1 text-xs text-emerald-700">
                              {tx('কুপন ছাড়', 'Coupon discount')}
                              {order.couponCode ? ` (${order.couponCode})` : ''}: −
                              {formatMoney(order.discount)}
                            </p>
                          )}
                          {Number(order?.deliveryCharge) > 0 && (
                            <p className="mt-1 text-xs text-gray-500">
                              {tx('ডেলিভারি চার্জ', 'Delivery charge')}: {formatMoney(order.deliveryCharge)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right align-top">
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
                {tx('কোনো অর্ডার পাওয়া যায়নি', 'No orders found')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ---------- Expenses ---------- */}
      {activeTab === 'expenses' && (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-gray-600">
                {tx(
                  `দেখানো হচ্ছে ${filteredExpenses.length}টি খরচ`,
                  `Showing ${filteredExpenses.length} expense${filteredExpenses.length === 1 ? '' : 's'}`
                )}
              </p>
              <p className="text-sm font-medium text-gray-800">
                {tx('দেখানো খরচের মোট:', 'Filtered total:')}{' '}
                <span className="text-red-600">{formatMoney(filteredExpensesTotal)}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={openAddExpense}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              <Plus size={18} />
              {tx('খরচ যোগ করুন', 'Add Expense')}
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">{tx('শিরোনাম ও নোট / বিবরণ', 'Title & note / narration')}</th>
                    <th className="px-4 py-3">{tx('খরচের ধরন', 'Expense type')}</th>
                    <th className="px-4 py-3">{tx('তারিখ', 'Date')}</th>
                    <th className="px-4 py-3 text-right">{tx('পরিমাণ', 'Amount')}</th>
                    <th className="px-4 py-3 text-right">{tx('কাজ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredExpenses.map((expense) => (
                    <tr key={expense.id} className="align-top hover:bg-gray-50/60">
                      <td className="max-w-md px-4 py-3">
                        <p className="font-semibold text-gray-900">{expense.title || '—'}</p>
                        {expense.note ? (
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-600">
                            {expense.note}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs italic text-gray-400">
                            {tx('কোনো নোট দেওয়া হয়নি', 'No note added')}
                          </p>
                        )}
                        {expense.reference ? (
                          <p className="mt-1 break-words text-xs text-gray-500">
                            {tx('রেফারেন্স / ভাউচার:', 'Reference / voucher:')} {expense.reference}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
                          {expenseCategoryLabel(expense.category)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                        {formatDate(expense.date, isEn)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-red-600">
                        {formatMoney(expense.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditExpense(expense)}
                            className="rounded-lg p-1.5 text-blue-600 transition hover:bg-blue-50"
                            title={tx('এডিট', 'Edit')}
                            aria-label={tx('খরচ এডিট করুন', 'Edit expense')}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(expense)}
                            className="rounded-lg p-1.5 text-red-600 transition hover:bg-red-50"
                            title={tx('মুছুন', 'Delete')}
                            aria-label={tx('খরচ মুছুন', 'Delete expense')}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredExpenses.length === 0 && (
              <div className="px-4 py-10 text-center">
                <p className="text-sm text-gray-500">
                  {expenses.length === 0
                    ? tx('এখনো কোনো খরচ নেই', 'No expenses yet')
                    : tx('ফিল্টার অনুযায়ী কোনো খরচ পাওয়া যায়নি', 'No expenses match these filters')}
                </p>
                {expenses.length === 0 && (
                  <button
                    type="button"
                    onClick={openAddExpense}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Plus size={16} />
                    {tx('প্রথম খরচ যোগ করুন', 'Add your first expense')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- Investments ---------- */}
      {activeTab === 'investments' && (
        <div>
          <div className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-relaxed text-blue-800 sm:text-sm">
            {tx(
              'বিনিয়োগ হলো ব্যবসায় ঢোকানো মূলধন। এটি বিক্রয় আয় নয়, তাই নিট লাভের হিসাবে যোগ হয় না — তবে মোট কত টাকা ব্যবসায় ঢুকেছে তা এখানে রেকর্ড রাখা যায়।',
              'Investments are capital put into the business. They are not sales income, so they are not added to net profit — but you can keep a complete record of how much money has been put into the business here.'
            )}
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-gray-600">
                {tx(
                  `দেখানো হচ্ছে ${filteredInvestments.length}টি বিনিয়োগ`,
                  `Showing ${filteredInvestments.length} investment${filteredInvestments.length === 1 ? '' : 's'}`
                )}
              </p>
              <p className="text-sm font-medium text-gray-800">
                {tx('দেখানো বিনিয়োগের মোট:', 'Filtered total:')}{' '}
                <span className="text-blue-600">{formatMoney(filteredInvestmentsTotal)}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={openAddInvestment}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              <Plus size={18} />
              {tx('বিনিয়োগ যোগ করুন', 'Add Investment')}
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">{tx('শিরোনাম ও নোট / বিবরণ', 'Title & note / narration')}</th>
                    <th className="px-4 py-3">{tx('বিনিয়োগের ধরন', 'Investment type')}</th>
                    <th className="px-4 py-3">{tx('উৎস', 'Source')}</th>
                    <th className="px-4 py-3">{tx('তারিখ', 'Date')}</th>
                    <th className="px-4 py-3 text-right">{tx('পরিমাণ', 'Amount')}</th>
                    <th className="px-4 py-3 text-right">{tx('কাজ', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredInvestments.map((item) => (
                    <tr key={item.id} className="align-top hover:bg-gray-50/60">
                      <td className="max-w-md px-4 py-3">
                        <p className="font-semibold text-gray-900">{item.title || '—'}</p>
                        {item.note ? (
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-600">
                            {item.note}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs italic text-gray-400">
                            {tx('কোনো নোট দেওয়া হয়নি', 'No note added')}
                          </p>
                        )}
                        {item.reference ? (
                          <p className="mt-1 break-words text-xs text-gray-500">
                            {tx('রেফারেন্স:', 'Reference:')} {item.reference}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                          {investmentTypeLabel(item.type)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{item.source || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                        {formatDate(item.date, isEn)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-blue-600">
                        {formatMoney(item.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditInvestment(item)}
                            className="rounded-lg p-1.5 text-blue-600 transition hover:bg-blue-50"
                            title={tx('এডিট', 'Edit')}
                            aria-label={tx('বিনিয়োগ এডিট করুন', 'Edit investment')}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteInvestment(item)}
                            className="rounded-lg p-1.5 text-red-600 transition hover:bg-red-50"
                            title={tx('মুছুন', 'Delete')}
                            aria-label={tx('বিনিয়োগ মুছুন', 'Delete investment')}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredInvestments.length === 0 && (
              <div className="px-4 py-10 text-center">
                <p className="text-sm text-gray-500">
                  {investments.length === 0
                    ? tx('এখনো কোনো বিনিয়োগের রেকর্ড নেই', 'No investment records yet')
                    : tx(
                        'ফিল্টার অনুযায়ী কোনো বিনিয়োগ পাওয়া যায়নি',
                        'No investments match these filters'
                      )}
                </p>
                {investments.length === 0 && (
                  <button
                    type="button"
                    onClick={openAddInvestment}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Plus size={16} />
                    {tx('প্রথম বিনিয়োগ যোগ করুন', 'Add your first investment')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- Expense modal ---------- */}
      {expenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">
                {editingExpenseId !== null
                  ? tx('খরচ এডিট', 'Edit Expense')
                  : tx('খরচ যোগ করুন', 'Add Expense')}
              </h2>
              <button
                type="button"
                onClick={() => setExpenseModal(false)}
                className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                aria-label={tx('বন্ধ করুন', 'Close')}
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleExpenseSubmit} className="space-y-4">
              <div>
                <label className={labelClass}>{tx('শিরোনাম', 'Title')}</label>
                <input
                  type="text"
                  value={expenseForm.title}
                  onChange={(event) =>
                    setExpenseForm({ ...expenseForm, title: event.target.value })
                  }
                  className={inputClass}
                  placeholder={tx('যেমন: পণ্য কেনা, বিদ্যুৎ বিল', 'e.g. Product purchase, electricity bill')}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>{tx('খরচের ধরন', 'Expense type')}</label>
                  <select
                    value={expenseForm.category}
                    onChange={(event) =>
                      setExpenseForm({ ...expenseForm, category: event.target.value })
                    }
                    className={inputClass}
                    required
                  >
                    <option value="">{tx('বেছে নিন', 'Select')}</option>
                    {expenseCategories.map((category) => (
                      <option key={category.value} value={category.value}>
                        {isEn ? category.en : category.bn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>{tx('পরিমাণ (৳)', 'Amount (৳)')}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={expenseForm.amount}
                    onChange={(event) =>
                      setExpenseForm({ ...expenseForm, amount: event.target.value })
                    }
                    className={inputClass}
                    required
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>{tx('তারিখ', 'Date')}</label>
                  <input
                    type="date"
                    value={expenseForm.date}
                    onChange={(event) =>
                      setExpenseForm({ ...expenseForm, date: event.target.value })
                    }
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    {tx('রেফারেন্স / ভাউচার (ঐচ্ছিক)', 'Reference / voucher (optional)')}
                  </label>
                  <input
                    type="text"
                    value={expenseForm.reference}
                    onChange={(event) =>
                      setExpenseForm({ ...expenseForm, reference: event.target.value })
                    }
                    className={inputClass}
                    placeholder={tx('যেমন: মেমো নম্বর, বিকাশ ট্রানজেকশন আইডি', 'e.g. memo no., bKash transaction ID')}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>{tx('নোট / বিবরণ', 'Note / narration')}</label>
                <textarea
                  value={expenseForm.note}
                  onChange={(event) =>
                    setExpenseForm({ ...expenseForm, note: event.target.value })
                  }
                  className={inputClass}
                  rows={3}
                  placeholder={tx(
                    'কী কেনা হয়েছে, কার কাছ থেকে, কী কারণে খরচ — পরে বুঝতে যেন সহজ হয়',
                    'What was bought, from whom and why — so the expense is easy to understand later'
                  )}
                />
                <p className="mt-1 text-xs text-gray-500">
                  {tx(
                    'এই নোটটি খরচের তালিকায় সরাসরি দেখা যাবে।',
                    'This note is shown directly in the expense list.'
                  )}
                </p>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  {editingExpenseId !== null
                    ? tx('আপডেট করুন', 'Update')
                    : tx('যোগ করুন', 'Add')}
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseModal(false)}
                  className="flex-1 rounded-lg bg-gray-200 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-300"
                >
                  {tx('বাতিল', 'Cancel')}
                </button>
              </div>
              <p className="text-center text-xs text-gray-500">
                {tx(
                  'সেভ করে লাইভ করতে উপরের সেভ বাটনে চাপুন।',
                  'After adding, press the Save button above to make it live.'
                )}
              </p>
            </form>
          </div>
        </div>
      )}

      {/* ---------- Investment modal ---------- */}
      {investmentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">
                {editingInvestmentId !== null
                  ? tx('বিনিয়োগ এডিট', 'Edit Investment')
                  : tx('বিনিয়োগ যোগ করুন', 'Add Investment')}
              </h2>
              <button
                type="button"
                onClick={() => setInvestmentModal(false)}
                className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                aria-label={tx('বন্ধ করুন', 'Close')}
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleInvestmentSubmit} className="space-y-4">
              <div>
                <label className={labelClass}>{tx('শিরোনাম', 'Title')}</label>
                <input
                  type="text"
                  value={investmentForm.title}
                  onChange={(event) =>
                    setInvestmentForm({ ...investmentForm, title: event.target.value })
                  }
                  className={inputClass}
                  placeholder={tx('যেমন: নতুন স্টকে মূলধন', 'e.g. Capital for new stock')}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>{tx('বিনিয়োগের ধরন', 'Investment type')}</label>
                  <select
                    value={investmentForm.type}
                    onChange={(event) =>
                      setInvestmentForm({ ...investmentForm, type: event.target.value })
                    }
                    className={inputClass}
                    required
                  >
                    <option value="">{tx('বেছে নিন', 'Select')}</option>
                    {investmentTypes.map((type) => (
                      <option key={type.value} value={type.value}>
                        {isEn ? type.en : type.bn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>{tx('পরিমাণ (৳)', 'Amount (৳)')}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={investmentForm.amount}
                    onChange={(event) =>
                      setInvestmentForm({ ...investmentForm, amount: event.target.value })
                    }
                    className={inputClass}
                    required
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>{tx('তারিখ', 'Date')}</label>
                  <input
                    type="date"
                    value={investmentForm.date}
                    onChange={(event) =>
                      setInvestmentForm({ ...investmentForm, date: event.target.value })
                    }
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label className={labelClass}>{tx('উৎস (ঐচ্ছিক)', 'Source (optional)')}</label>
                  <input
                    type="text"
                    value={investmentForm.source}
                    onChange={(event) =>
                      setInvestmentForm({ ...investmentForm, source: event.target.value })
                    }
                    className={inputClass}
                    placeholder={tx('যেমন: নিজের সঞ্চয়, অংশীদার', 'e.g. Own savings, partner')}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>{tx('নোট / বিবরণ', 'Note / narration')}</label>
                <textarea
                  value={investmentForm.note}
                  onChange={(event) =>
                    setInvestmentForm({ ...investmentForm, note: event.target.value })
                  }
                  className={inputClass}
                  rows={3}
                  placeholder={tx(
                    'টাকাটি কোথা থেকে এসেছে এবং কী কাজে লাগানো হচ্ছে',
                    'Where the money came from and what it will be used for'
                  )}
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  {editingInvestmentId !== null
                    ? tx('আপডেট করুন', 'Update')
                    : tx('যোগ করুন', 'Add')}
                </button>
                <button
                  type="button"
                  onClick={() => setInvestmentModal(false)}
                  className="flex-1 rounded-lg bg-gray-200 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-300"
                >
                  {tx('বাতিল', 'Cancel')}
                </button>
              </div>
              <p className="text-center text-xs text-gray-500">
                {tx(
                  'সেভ করে লাইভ করতে উপরের সেভ বাটনে চাপুন।',
                  'After adding, press the Save button above to make it live.'
                )}
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminAccounts
