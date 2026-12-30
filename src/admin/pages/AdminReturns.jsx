import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  Eye,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import {
  ADMIN_BTN_DANGER,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_ICON_BTN,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  ADMIN_TABLE_HEAD_ROW,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminStatCard,
} from '../../components/admin/AdminUI'
import { formatTaka } from '../constants/orderStatus'
import { useAdminLang } from '../i18n/AdminLanguage'
import {
  RETURN_REASONS,
  RETURN_STATUSES,
  RETURN_STATUS_STYLES,
  flattenReturns,
  reasonLabel,
  remainingReturnQty,
  statusLabel,
  suggestedRefund,
  typeLabel,
} from '../../utils/returns'
import { variantLabel } from '../../utils/variants'

const formatDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const customerName = (order) =>
  order?.shippingAddress?.fullName || order?.userName || order?.fullName || '—'

const customerPhone = (order) =>
  order?.shippingAddress?.phone || order?.phone || order?.userPhone || '—'

const itemsSummary = (ret) =>
  (ret?.items || [])
    .map((item) => `${item.name || 'Product'} × ${item.quantity}`)
    .join(', ')

const REFUND_METHODS = [
  { value: 'bkash', label: 'bKash' },
  { value: 'nagad', label: 'Nagad' },
  { value: 'rocket', label: 'Rocket' },
  { value: 'cash', label: 'নগদ' },
  { value: 'other', label: 'অন্য' },
]

const AdminReturns = () => {
  const { orders, updateReturn, cancelReturnRequest, createManualReturn, refreshOrders } =
    useAuth()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)
  const reasonText = (key) => reasonLabel(key, isEn)

  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [selectedKey, setSelectedKey] = useState(null)
  const [refreshing, setRefreshing] = useState(false)

  // Draft fields for the detail modal actions.
  const [refundAmount, setRefundAmount] = useState('')
  const [refundMethod, setRefundMethod] = useState('bkash')
  const [refundAccount, setRefundAccount] = useState('')
  const [refundTxn, setRefundTxn] = useState('')
  const [refundNote, setRefundNote] = useState('')
  const [rejectReason, setRejectReason] = useState('')
  const [exchangePays, setExchangePays] = useState('')
  const [exchangeWeRefund, setExchangeWeRefund] = useState('')
  const [exchangeNote, setExchangeNote] = useState('')

  // Manual return modal.
  const [manualOpen, setManualOpen] = useState(false)
  const [manualOrderId, setManualOrderId] = useState('')
  const [manualSelected, setManualSelected] = useState({})
  const [manualType, setManualType] = useState('return')
  const [manualReason, setManualReason] = useState('change_of_mind')
  const [manualNote, setManualNote] = useState('')
  const [manualExchangeNote, setManualExchangeNote] = useState('')

  const rows = useMemo(() => flattenReturns(Array.isArray(orders) ? orders : []), [orders])
  const selected = selectedKey
    ? rows.find(
        (row) =>
          String(row.order.id) === String(selectedKey.orderId) &&
          String(row.ret.id) === String(selectedKey.returnId)
      ) || null
    : null

  const stats = useMemo(() => {
    const countBy = (status) => rows.filter((row) => row.ret.status === status).length
    const refunded = rows.reduce((sum, row) => {
      if (row.ret.status !== 'Completed') return sum
      if (row.ret.type === 'exchange') {
        return sum + Math.max(0, Number(row.ret.exchange?.weRefund) || 0)
      }
      return sum + Math.max(0, Number(row.ret.refund?.amount) || 0)
    }, 0)
    return {
      requested: countBy('Requested'),
      approved: countBy('Approved'),
      received: countBy('Received'),
      completed: countBy('Completed'),
      refunded,
    }
  }, [rows])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((row) => {
      const { order, ret } = row
      if (statusFilter !== 'all' && ret.status !== statusFilter) return false
      if (typeFilter !== 'all' && (ret.type || 'return') !== typeFilter) return false
      if (!needle) return true
      return [
        order.id,
        customerName(order),
        customerPhone(order),
        itemsSummary(ret),
        reasonText(ret.reason),
        ret.note,
        ret.exchangeNote,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, statusFilter, typeFilter, query, isEn])

  const deliveredOrders = useMemo(
    () =>
      (Array.isArray(orders) ? orders : [])
        .filter((order) => order?.status === 'Delivered')
        .sort(
          (a, b) =>
            (new Date(b.createdAt || b.created_at || 0).getTime() || 0) -
            (new Date(a.createdAt || a.created_at || 0).getTime() || 0)
        ),
    [orders]
  )
  const manualOrder = deliveredOrders.find((o) => String(o.id) === String(manualOrderId)) || null

  const resetDrafts = (order, ret) => {
    setRefundAmount(String(suggestedRefund(order, ret)))
    setRefundMethod('bkash')
    setRefundAccount(customerPhone(order) === '—' ? '' : String(customerPhone(order)))
    setRefundTxn('')
    setRefundNote('')
    setRejectReason('')
    setExchangePays(String(ret?.exchange?.customerPays || ''))
    setExchangeWeRefund(String(ret?.exchange?.weRefund || ''))
    setExchangeNote(ret?.exchange?.note || '')
  }

  const openReturn = (row) => {
    setSelectedKey({ orderId: row.order.id, returnId: row.ret.id })
    resetDrafts(row.order, row.ret)
  }

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await refreshOrders?.()
    } finally {
      setRefreshing(false)
    }
  }

  /* ------------------------------------------------------- action handlers */
  const approve = (order, ret) => {
    updateReturn(order.id, ret.id, { status: 'Approved', approvedAt: new Date().toISOString() }, 'Approved')
    toast.success(tx('রিটার্ন অনুমোদন করা হয়েছে', 'Return approved'))
  }

  const reject = (order, ret) => {
    const reason = rejectReason.trim()
    updateReturn(
      order.id,
      ret.id,
      { status: 'Rejected', rejectedAt: new Date().toISOString(), rejectionReason: reason },
      reason ? `Rejected: ${reason}` : 'Rejected'
    )
    toast.success(tx('অনুরোধ প্রত্যাখ্যান করা হয়েছে', 'Request rejected'))
  }

  const cancelOpen = async (order, ret) => {
    if (!window.confirm(tx('এই অনুরোধটি বাতিল করবেন?', 'Cancel this request?'))) return
    const result = await cancelReturnRequest(order.id, ret.id)
    if (result?.ok) toast.success(tx('অনুরোধ বাতিল করা হয়েছে', 'Request cancelled'))
  }

  const markReceived = (order, ret, result) => {
    const passed = result === 'passed'
    updateReturn(
      order.id,
      ret.id,
      { status: 'Received', inspection: result, receivedAt: new Date().toISOString() },
      passed
        ? 'Product received — passed inspection (restocked)'
        : 'Product received — failed inspection (not restocked)'
    )
    toast.success(
      passed
        ? tx('পণ্য গৃহীত হয়েছে এবং স্টকে ফেরত গেছে', 'Item received and restocked')
        : tx('পণ্য গৃহীত হয়েছে (স্টকে ফেরত যায়নি)', 'Item received (not restocked)')
    )
  }

  const completeReturn = (order, ret) => {
    const amount = Math.max(0, Number(refundAmount) || 0)
    const now = new Date().toISOString()
    const patch = {
      status: 'Completed',
      completedAt: now,
      refund: {
        amount,
        method: refundMethod,
        accountNumber: refundAccount.trim(),
        transactionId: refundTxn.trim(),
        note: refundNote.trim(),
        paidAt: now,
      },
    }
    updateReturn(order.id, ret.id, patch, `Refund ${formatTaka(amount)} via ${refundMethod}`)
    toast.success(tx('রিফান্ড সম্পন্ন হিসেবে চিহ্নিত হয়েছে', 'Refund marked as completed'))
  }

  const completeExchange = (order, ret) => {
    const customerPays = Math.max(0, Number(exchangePays) || 0)
    const weRefund = Math.max(0, Number(exchangeWeRefund) || 0)
    const now = new Date().toISOString()
    const patch = {
      status: 'Completed',
      completedAt: now,
      exchange: {
        customerPays,
        weRefund,
        note: exchangeNote.trim(),
      },
    }
    if (weRefund > 0) {
      patch.refund = {
        amount: weRefund,
        method: refundMethod,
        accountNumber: refundAccount.trim(),
        transactionId: refundTxn.trim(),
        note: exchangeNote.trim(),
        paidAt: now,
      }
    }
    updateReturn(
      order.id,
      ret.id,
      patch,
      `Exchange completed${weRefund > 0 ? ` — refund ${formatTaka(weRefund)}` : ''}${
        customerPays > 0 ? ` — customer paid ${formatTaka(customerPays)}` : ''
      }`
    )
    toast.success(tx('এক্সচেঞ্জ সম্পন্ন হিসেবে চিহ্নিত হয়েছে', 'Exchange marked as completed'))
  }

  /* ----------------------------------------------------------- manual form */
  const openManual = () => {
    setManualOrderId('')
    setManualSelected({})
    setManualType('return')
    setManualReason('change_of_mind')
    setManualNote('')
    setManualExchangeNote('')
    setManualOpen(true)
  }

  const manualItems = manualOrder
    ? (manualOrder.items || [])
        .map((item, index) => ({ item, index, remaining: remainingReturnQty(manualOrder, index) }))
        .filter((row) => row.remaining > 0)
    : []

  const toggleManualItem = (index) => {
    setManualSelected((prev) => {
      const next = { ...prev }
      if (next[index]) delete next[index]
      else next[index] = 1
      return next
    })
  }

  const setManualQty = (index, value, max) => {
    const qty = Math.max(1, Math.min(max, Math.floor(Number(value) || 1)))
    setManualSelected((prev) => ({ ...prev, [index]: qty }))
  }

  const submitManual = () => {
    if (!manualOrder) {
      toast.error(tx('অর্ডার নির্বাচন করুন', 'Select an order'))
      return
    }
    const items = Object.entries(manualSelected)
      .map(([index, quantity]) => ({ index: Number(index), quantity: Number(quantity) || 1 }))
      .filter((entry) => Number.isInteger(entry.index) && entry.quantity > 0)
    if (items.length === 0) {
      toast.error(tx('অন্তত একটি পণ্য নির্বাচন করুন', 'Select at least one item'))
      return
    }
    if (manualType === 'exchange' && !manualExchangeNote.trim()) {
      toast.error(tx('কোন পণ্য চান লিখুন', 'Write which item is wanted'))
      return
    }
    const updated = createManualReturn(manualOrder.id, {
      type: manualType,
      reason: manualReason,
      note: manualNote.trim(),
      exchangeNote: manualType === 'exchange' ? manualExchangeNote.trim() : '',
      photos: [],
      items,
    })
    if (updated) setManualOpen(false)
  }

  /* ------------------------------------------------------------------ view */
  const statusBadge = (status) => (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${
        RETURN_STATUS_STYLES[status] || 'bg-gray-100 text-gray-600 ring-gray-200'
      }`}
    >
      {statusLabel(status, isEn)}
    </span>
  )

  const renderActions = () => {
    if (!selected) return null
    const { order, ret } = selected
    const status = ret.status || 'Requested'

    if (status === 'Requested') {
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => approve(order, ret)} className={ADMIN_BTN_PRIMARY}>
              <CheckCircle2 size={16} />
              {tx('অনুমোদন করুন', 'Approve')}
            </button>
            <button type="button" onClick={() => cancelOpen(order, ret)} className={ADMIN_BTN_DANGER}>
              <XCircle size={16} />
              {tx('বাতিল করুন', 'Cancel')}
            </button>
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS} htmlFor="reject-reason">
              {tx('প্রত্যাখ্যানের কারণ (ঐচ্ছিক)', 'Rejection reason (optional)')}
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="reject-reason"
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                className={`${ADMIN_INPUT_CLASS} min-w-[200px] flex-1`}
                placeholder={tx('যেমন: পণ্য ব্যবহার করা হয়েছে', 'e.g. product was used')}
              />
              <button type="button" onClick={() => reject(order, ret)} className={ADMIN_BTN_DANGER}>
                {tx('প্রত্যাখ্যান করুন', 'Reject')}
              </button>
            </div>
          </div>
        </div>
      )
    }

    if (status === 'Approved') {
      return (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            {tx(
              'পণ্য হাতে পেয়ে যাচাই করুন। ঠিক থাকলে স্টকে ফেরত যাবে, ক্ষতিগ্রস্ত হলে যাবে না।',
              'Inspect the item once received. Passed items go back to stock; damaged ones do not.'
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => markReceived(order, ret, 'passed')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <PackageCheck size={16} />
              {tx('পণ্য ঠিক আছে — স্টকে ফেরত দিন', 'Item OK — restock')}
            </button>
            <button
              type="button"
              onClick={() => markReceived(order, ret, 'failed')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 transition hover:bg-amber-100"
            >
              <XCircle size={16} />
              {tx('ক্ষতিগ্রস্ত — স্টকে নয়', 'Damaged — do not restock')}
            </button>
            <button type="button" onClick={() => cancelOpen(order, ret)} className={ADMIN_BTN_DANGER}>
              {tx('বাতিল করুন', 'Cancel')}
            </button>
          </div>
        </div>
      )
    }

    if (status === 'Received') {
      const inspectionBar = (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
          <span className="text-gray-700">
            {tx('ইনস্পেকশন:', 'Inspection:')}{' '}
            <span className="font-semibold">
              {ret.inspection === 'passed'
                ? tx('পাস (স্টকে ফেরত গেছে)', 'Passed (restocked)')
                : ret.inspection === 'failed'
                  ? tx('ফেল (স্টকে যায়নি)', 'Failed (not restocked)')
                  : tx('সেট হয়নি', 'Not set')}
            </span>
          </span>
          <div className="flex gap-1.5">
            {ret.inspection !== 'passed' && (
              <button
                type="button"
                onClick={() => {
                  updateReturn(order.id, ret.id, { inspection: 'passed' }, '')
                  toast.success(tx('স্টকে ফেরত যোগ হয়েছে', 'Added back to stock'))
                }}
                className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 transition hover:bg-emerald-100"
              >
                {tx('পাস — স্টকে দিন', 'Pass — restock')}
              </button>
            )}
            {ret.inspection === 'passed' && (
              <button
                type="button"
                onClick={() => {
                  updateReturn(order.id, ret.id, { inspection: 'failed' }, '')
                  toast.success(tx('স্টক থেকে বাদ দেওয়া হয়েছে', 'Removed from stock'))
                }}
                className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 transition hover:bg-amber-100"
              >
                {tx('ফেল — স্টক ফেরত নিন', 'Fail — undo restock')}
              </button>
            )}
          </div>
        </div>
      )

      if (ret.type === 'exchange') {
        return (
          <div className="space-y-3">
            {inspectionBar}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={ADMIN_LABEL_CLASS} htmlFor="exchange-pays">
                  {tx('কাস্টমার দেবে (৳)', 'Customer pays (৳)')}
                </label>
                <input
                  id="exchange-pays"
                  type="number"
                  min="0"
                  value={exchangePays}
                  onChange={(event) => setExchangePays(event.target.value)}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS} htmlFor="exchange-refund">
                  {tx('আমরা ফেরত দেব (৳)', 'We refund (৳)')}
                </label>
                <input
                  id="exchange-refund"
                  type="number"
                  min="0"
                  value={exchangeWeRefund}
                  onChange={(event) => setExchangeWeRefund(event.target.value)}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
            </div>
            {Number(exchangeWeRefund) > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={ADMIN_LABEL_CLASS} htmlFor="exchange-method">
                    {tx('রিফান্ড মেথড', 'Refund method')}
                  </label>
                  <select
                    id="exchange-method"
                    value={refundMethod}
                    onChange={(event) => setRefundMethod(event.target.value)}
                    className={ADMIN_INPUT_CLASS}
                  >
                    {REFUND_METHODS.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={ADMIN_LABEL_CLASS} htmlFor="exchange-account">
                    {tx('অ্যাকাউন্ট / নম্বর', 'Account / number')}
                  </label>
                  <input
                    id="exchange-account"
                    value={refundAccount}
                    onChange={(event) => setRefundAccount(event.target.value)}
                    className={ADMIN_INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={ADMIN_LABEL_CLASS} htmlFor="exchange-txn">
                    {tx('ট্রানজেকশন আইডি', 'Transaction ID')}
                  </label>
                  <input
                    id="exchange-txn"
                    value={refundTxn}
                    onChange={(event) => setRefundTxn(event.target.value)}
                    className={ADMIN_INPUT_CLASS}
                  />
                </div>
              </div>
            )}
            <div>
              <label className={ADMIN_LABEL_CLASS} htmlFor="exchange-note">
                {tx('নোট', 'Note')}
              </label>
              <input
                id="exchange-note"
                value={exchangeNote}
                onChange={(event) => setExchangeNote(event.target.value)}
                className={ADMIN_INPUT_CLASS}
                placeholder={tx('যেমন: নতুন পণ্য পাঠানো হয়েছে', 'e.g. replacement item sent')}
              />
            </div>
            <button type="button" onClick={() => completeExchange(order, ret)} className={ADMIN_BTN_PRIMARY}>
              <CheckCircle2 size={16} />
              {tx('এক্সচেঞ্জ সম্পন্ন করুন', 'Complete exchange')}
            </button>
          </div>
        )
      }
      return (
        <div className="space-y-3">
          {inspectionBar}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ADMIN_LABEL_CLASS} htmlFor="refund-amount">
                {tx('রিফান্ড অ্যামাউন্ট (৳)', 'Refund amount (৳)')}
              </label>
              <input
                id="refund-amount"
                type="number"
                min="0"
                value={refundAmount}
                onChange={(event) => setRefundAmount(event.target.value)}
                className={ADMIN_INPUT_CLASS}
              />
              <p className="mt-1 text-[11px] text-gray-500">
                {ret.deliveryRefunded
                  ? tx('পণ্যের মূল্য + ডেলিভারি চার্জ', 'Item price + delivery charge')
                  : tx('শুধু পণ্যের মূল্য (ডেলিভারি চার্জ ছাড়া)', 'Item price only (no delivery charge)')}
              </p>
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS} htmlFor="refund-method">
                {tx('রিফান্ড মেথড', 'Refund method')}
              </label>
              <select
                id="refund-method"
                value={refundMethod}
                onChange={(event) => setRefundMethod(event.target.value)}
                className={ADMIN_INPUT_CLASS}
              >
                {REFUND_METHODS.map((method) => (
                  <option key={method.value} value={method.value}>
                    {method.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS} htmlFor="refund-account">
                {tx('অ্যাকাউন্ট / নম্বর', 'Account / number')}
              </label>
              <input
                id="refund-account"
                value={refundAccount}
                onChange={(event) => setRefundAccount(event.target.value)}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS} htmlFor="refund-txn">
                {tx('ট্রানজেকশন আইডি', 'Transaction ID')}
              </label>
              <input
                id="refund-txn"
                value={refundTxn}
                onChange={(event) => setRefundTxn(event.target.value)}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS} htmlFor="refund-note">
              {tx('নোট (ঐচ্ছিক)', 'Note (optional)')}
            </label>
            <input
              id="refund-note"
              value={refundNote}
              onChange={(event) => setRefundNote(event.target.value)}
              className={ADMIN_INPUT_CLASS}
            />
          </div>
          <button type="button" onClick={() => completeReturn(order, ret)} className={ADMIN_BTN_PRIMARY}>
            <CheckCircle2 size={16} />
            {tx('রিফান্ড সম্পন্ন করুন', 'Complete refund')}
          </button>
        </div>
      )
    }

    if (status === 'Completed') {
      if (ret.type === 'exchange') {
        const exchange = ret.exchange || {}
        return (
          <div className="rounded-lg bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900">
            <p className="font-semibold">{tx('এক্সচেঞ্জ সম্পন্ন', 'Exchange completed')}</p>
            <p className="mt-1">
              {tx('কাস্টমার দিয়েছে:', 'Customer paid:')} {formatTaka(exchange.customerPays || 0)} ·{' '}
              {tx('আমরা ফেরত দিয়েছি:', 'We refunded:')} {formatTaka(exchange.weRefund || 0)}
            </p>
            {exchange.note ? <p className="mt-1 text-emerald-800">{exchange.note}</p> : null}
          </div>
        )
      }
      const refund = ret.refund || {}
      return (
        <div className="rounded-lg bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900">
          <p className="font-semibold">
            {tx('রিফান্ড সম্পন্ন:', 'Refund completed:')} {formatTaka(refund.amount || 0)}
          </p>
          <p className="mt-1">
            {tx('মেথড:', 'Method:')} {refund.method || '—'}
            {refund.accountNumber ? ` · ${refund.accountNumber}` : ''}
            {refund.transactionId ? ` · ${refund.transactionId}` : ''}
          </p>
          {refund.note ? <p className="mt-1 text-emerald-800">{refund.note}</p> : null}
        </div>
      )
    }

    return (
      <div className="rounded-lg bg-gray-50 px-3.5 py-3 text-sm text-gray-600">
        {status === 'Rejected'
          ? tx('এই অনুরোধটি প্রত্যাখ্যান করা হয়েছে।', 'This request was rejected.')
          : tx('এই অনুরোধটি বাতিল করা হয়েছে।', 'This request was cancelled.')}
        {ret.rejectionReason ? ` — ${ret.rejectionReason}` : ''}
      </div>
    )
  }

  return (
    <div className="pb-10">
      <AdminPageHeader
        icon={RotateCcw}
        title={tx('রিটার্ন ও এক্সচেঞ্জ', 'Returns & Exchanges')}
        description={tx(
          'ডেলিভারির পর গ্রাহকের রিটার্ন / এক্সচেঞ্জ অনুরোধ দেখুন, অনুমোদন দিন, যাচাই করুন ও রিফান্ড রেকর্ড করুন',
          'Review customer return and exchange requests, approve, inspect and record refunds'
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className={ADMIN_BTN_SECONDARY}
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
              {tx('রিফ্রেশ', 'Refresh')}
            </button>
            <button type="button" onClick={openManual} className={ADMIN_BTN_PRIMARY}>
              <Plus size={16} />
              {tx('ম্যানুয়াল রিটার্ন', 'Manual return')}
            </button>
          </div>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <AdminStatCard
          icon={RotateCcw}
          tone="amber"
          label={tx('নতুন অনুরোধ', 'New requests')}
          value={stats.requested.toLocaleString('en-US')}
          hint={tx('অনুমোদনের অপেক্ষায়', 'Waiting for approval')}
        />
        <AdminStatCard
          icon={CheckCircle2}
          tone="blue"
          label={tx('অনুমোদিত', 'Approved')}
          value={stats.approved.toLocaleString('en-US')}
          hint={tx('পণ্যের অপেক্ষায়', 'Waiting for item')}
        />
        <AdminStatCard
          icon={PackageCheck}
          tone="purple"
          label={tx('পণ্য গৃহীত', 'Received')}
          value={stats.received.toLocaleString('en-US')}
          hint={tx('রিফান্ড বাকি', 'Refund pending')}
        />
        <AdminStatCard
          icon={CheckCircle2}
          tone="green"
          label={tx('সম্পন্ন', 'Completed')}
          value={stats.completed.toLocaleString('en-US')}
          hint={tx('রিফান্ড / এক্সচেঞ্জ শেষ', 'Refund / exchange done')}
        />
        <AdminStatCard
          icon={RotateCcw}
          tone="gray"
          label={tx('মোট রিফান্ড', 'Total refunded')}
          value={formatTaka(stats.refunded)}
          hint={tx('সম্পন্ন রিটার্ন থেকে', 'From completed returns')}
        />
      </div>

      <AdminPanel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tx('অর্ডার, কাস্টমার, ফোন বা পণ্য খুঁজুন', 'Search order, customer, phone or item')}
              className={`${ADMIN_INPUT_CLASS} pl-9`}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label={tx('স্ট্যাটাস ফিল্টার', 'Status filter')}
            className={`${ADMIN_INPUT_CLASS} w-auto`}
          >
            <option value="all">{tx('সব স্ট্যাটাস', 'All statuses')}</option>
            {RETURN_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status, isEn)}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label={tx('ধরন ফিল্টার', 'Type filter')}
            className={`${ADMIN_INPUT_CLASS} w-auto`}
          >
            <option value="all">{tx('সব ধরন', 'All types')}</option>
            <option value="return">{tx('রিটার্ন', 'Return')}</option>
            <option value="exchange">{tx('এক্সচেঞ্জ', 'Exchange')}</option>
          </select>
        </div>

        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-4 py-3">{tx('অর্ডার', 'Order')}</th>
                  <th className="px-4 py-3">{tx('কাস্টমার', 'Customer')}</th>
                  <th className="px-4 py-3">{tx('পণ্য', 'Items')}</th>
                  <th className="px-4 py-3">{tx('ধরন / কারণ', 'Type / reason')}</th>
                  <th className="px-4 py-3">{tx('অনুরোধের সময়', 'Requested')}</th>
                  <th className="px-4 py-3">{tx('স্ট্যাটাস', 'Status')}</th>
                  <th className="px-4 py-3 text-right">{tx('কাজ', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(({ order, ret }) => (
                  <tr
                    key={`${order.id}-${ret.id}`}
                    className="transition hover:bg-orange-50/30"
                  >
                    <td className="whitespace-nowrap px-4 py-3 align-top font-semibold text-gray-900">
                      #{order.id}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-gray-900" data-no-i18n>
                        {customerName(order)}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500" data-no-i18n>
                        {customerPhone(order)}
                      </p>
                    </td>
                    <td className="max-w-[260px] px-4 py-3 align-top text-gray-700">
                      <p className="line-clamp-2 text-xs">{itemsSummary(ret)}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-gray-900">
                        {typeLabel(ret.type || 'return', isEn)}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">{reasonText(ret.reason)}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 align-top text-xs text-gray-600">
                      {formatDateTime(ret.requestedAt)}
                    </td>
                    <td className="px-4 py-3 align-top">{statusBadge(ret.status)}</td>
                    <td className="px-4 py-3 align-top text-right">
                      <button
                        type="button"
                        onClick={() => openReturn({ order, ret })}
                        className={`${ADMIN_ICON_BTN} text-blue-600 hover:bg-blue-50 hover:text-blue-700`}
                        title={tx('বিস্তারিত দেখুন', 'View details')}
                        aria-label={`${tx('রিটার্ন দেখুন', 'View return')} ${order.id}`}
                      >
                        <Eye size={17} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AdminEmptyState
            icon={RotateCcw}
            title={tx('কোনো রিটার্ন অনুরোধ নেই', 'No return requests')}
            description={tx(
              'গ্রাহক ডেলিভারি হওয়া অর্ডারে রিটার্ন বা এক্সচেঞ্জের অনুরোধ করলে এখানে দেখা যাবে।',
              'Customer return or exchange requests on delivered orders will appear here.'
            )}
          />
        )}
      </AdminPanel>

      {/* -------------------------------------------------- detail modal */}
      {selected && (
        <AdminModal
          open
          onClose={() => setSelectedKey(null)}
          icon={RotateCcw}
          title={`${typeLabel(selected.ret.type || 'return', isEn)} #${selected.ret.id}`}
          subtitle={`${tx('অর্ডার', 'Order')} #${selected.order.id} · ${customerName(selected.order)}`}
          maxWidth="max-w-2xl"
          footer={
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500">
                {tx('স্ট্যাটাস:', 'Status:')} {statusLabel(selected.ret.status, isEn)}
              </span>
              <button type="button" onClick={() => setSelectedKey(null)} className={ADMIN_BTN_SECONDARY}>
                {tx('বন্ধ করুন', 'Close')}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {statusBadge(selected.ret.status)}
              <span className="text-xs text-gray-500">
                {tx('অনুরোধ:', 'Requested:')} {formatDateTime(selected.ret.requestedAt)}
              </span>
            </div>

            <div className="rounded-lg border border-gray-200 p-3.5">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                {tx('গ্রাহকের তথ্য', 'Customer')}
              </h3>
              <div className="grid gap-1 text-sm text-gray-700 sm:grid-cols-2">
                <p>
                  <span className="font-medium">{tx('নাম:', 'Name:')}</span>{' '}
                  <span data-no-i18n>{customerName(selected.order)}</span>
                </p>
                <p>
                  <span className="font-medium">{tx('ফোন:', 'Phone:')}</span>{' '}
                  <span data-no-i18n>{customerPhone(selected.order)}</span>
                </p>
                <p className="sm:col-span-2">
                  <span className="font-medium">{tx('ঠিকানা:', 'Address:')}</span>{' '}
                  {[
                    selected.order.shippingAddress?.address,
                    selected.order.shippingAddress?.upazila,
                    selected.order.shippingAddress?.district,
                    selected.order.shippingAddress?.division,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </p>
                <p>
                  <span className="font-medium">{tx('অর্ডার মোট:', 'Order total:')}</span>{' '}
                  {formatTaka(selected.order.total)}
                </p>
                <p>
                  <span className="font-medium">{tx('পেমেন্ট:', 'Payment:')}</span>{' '}
                  {selected.order.paymentMethod === 'cod'
                    ? tx('ক্যাশ অন ডেলিভারি', 'Cash on Delivery')
                    : selected.order.paymentMethod || '—'}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-gray-200 p-3.5">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                {tx('অনুরোধকৃত পণ্য', 'Requested items')}
              </h3>
              <ul className="divide-y divide-gray-100">
                {(selected.ret.items || []).map((item, idx) => (
                  <li key={`${item.index}-${idx}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-gray-900" data-no-i18n>
                        {item.name || 'Product'}
                      </p>
                      <p className="text-xs text-gray-500">
                        {[variantLabel(item, isEn), item.unit].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-sm">
                      <p className="text-gray-700">
                        × {item.quantity} · {formatTaka(item.price)}
                      </p>
                      <p className="font-semibold text-gray-900">
                        {formatTaka((Number(item.price) || 0) * (Number(item.quantity) || 0))}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-1 border-t border-gray-100 pt-2 text-sm text-gray-700">
                <p>
                  <span className="font-medium">{tx('কারণ:', 'Reason:')}</span>{' '}
                  {reasonText(selected.ret.reason)}
                </p>
                {selected.ret.note ? (
                  <p>
                    <span className="font-medium">{tx('নোট:', 'Note:')}</span> {selected.ret.note}
                  </p>
                ) : null}
                {selected.ret.type === 'exchange' && selected.ret.exchangeNote ? (
                  <p>
                    <span className="font-medium">{tx('যা চেয়েছেন:', 'Wanted:')}</span>{' '}
                    {selected.ret.exchangeNote}
                  </p>
                ) : null}
                {selected.ret.deliveryRefunded ? (
                  <p className="text-xs text-gray-500">
                    {tx('ডেলিভারি চার্জ রিফান্ডের আওতায় আছে', 'Delivery charge is refundable')}
                  </p>
                ) : null}
              </div>
              {Array.isArray(selected.ret.photos) && selected.ret.photos.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {selected.ret.photos.map((photo, idx) => (
                    <a
                      key={`${selected.ret.id}-photo-${idx}`}
                      href={photo}
                      target="_blank"
                      rel="noreferrer"
                      className="block h-20 w-20 overflow-hidden rounded-lg border border-gray-200 bg-white"
                    >
                      <img src={photo} alt="" className="h-full w-full object-cover" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-gray-200 p-3.5">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                {tx('ইতিহাস', 'History')}
              </h3>
              <ul className="space-y-1.5 text-xs text-gray-600">
                {(selected.ret.history || []).map((entry, idx) => (
                  <li key={idx} className="flex flex-wrap gap-1.5">
                    <span className="font-semibold text-gray-800">
                      {statusLabel(entry.status, isEn)}
                    </span>
                    <span>{formatDateTime(entry.date)}</span>
                    {entry.note ? <span>— {entry.note}</span> : null}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3.5">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500">
                {tx('পরবর্তী ধাপ', 'Next step')}
              </h3>
              {renderActions()}
            </div>
          </div>
        </AdminModal>
      )}

      {/* ------------------------------------------- manual return modal */}
      {manualOpen && (
        <AdminModal
          open
          onClose={() => setManualOpen(false)}
          icon={Plus}
          title={tx('ম্যানুয়াল রিটার্ন / এক্সচেঞ্জ', 'Manual return / exchange')}
          subtitle={tx(
            'ফোন বা হোয়াটসঅ্যাপে ঠিক হওয়া রিটার্ন এখানে যোগ করুন — ৭ দিনের সীমা প্রযোজ্য নয়',
            'Add a return agreed over phone or WhatsApp — the 7-day window does not apply'
          )}
          maxWidth="max-w-xl"
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setManualOpen(false)} className={ADMIN_BTN_SECONDARY}>
                {tx('বাতিল', 'Cancel')}
              </button>
              <button type="button" onClick={submitManual} className={ADMIN_BTN_PRIMARY}>
                {tx('রিটার্ন যোগ করুন', 'Add return')}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div>
              <label className={ADMIN_LABEL_CLASS} htmlFor="manual-order">
                {tx('ডেলিভারি হওয়া অর্ডার', 'Delivered order')}
              </label>
              <select
                id="manual-order"
                value={manualOrderId}
                onChange={(event) => {
                  setManualOrderId(event.target.value)
                  setManualSelected({})
                }}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="">{tx('অর্ডার নির্বাচন করুন', 'Select an order')}</option>
                {deliveredOrders.map((order) => (
                  <option key={order.id} value={order.id}>
                    #{order.id} — {customerName(order)} — {customerPhone(order)}
                  </option>
                ))}
              </select>
            </div>

            {manualOrder && (
              <>
                <div>
                  <p className={`${ADMIN_LABEL_CLASS}`}>{tx('পণ্য ও পরিমাণ', 'Items & quantity')}</p>
                  {manualItems.length === 0 ? (
                    <p className="text-sm text-gray-500">
                      {tx('এই অর্ডারে আর রিটার্ন করার পণ্য নেই।', 'No items left to return on this order.')}
                    </p>
                  ) : (
                    <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                      {manualItems.map(({ item, index, remaining }) => {
                        const checked = Boolean(manualSelected[index])
                        const qty = Number(manualSelected[index]) || 1
                        return (
                          <li key={`${item.id}-${index}`} className="flex items-center gap-2.5 px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleManualItem(index)}
                              className="h-4 w-4 accent-[#EF4A23]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-gray-900" data-no-i18n>
                                {item.name}
                              </p>
                              <p className="text-xs text-gray-500">
                                {variantLabel(item, isEn) ? `${variantLabel(item, isEn)} · ` : ''}
                                {formatTaka(item.price)} · {tx('রিটার্নযোগ্য', 'returnable')} {remaining}
                              </p>
                            </div>
                            {checked && remaining > 1 && (
                              <input
                                type="number"
                                min={1}
                                max={remaining}
                                value={qty}
                                onChange={(event) => setManualQty(index, event.target.value, remaining)}
                                aria-label={tx('পরিমাণ', 'Quantity')}
                                className="w-16 rounded-md border border-gray-300 px-2 py-1 text-center text-sm"
                              />
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className={ADMIN_LABEL_CLASS} htmlFor="manual-type">
                      {tx('ধরন', 'Type')}
                    </label>
                    <select
                      id="manual-type"
                      value={manualType}
                      onChange={(event) => setManualType(event.target.value)}
                      className={ADMIN_INPUT_CLASS}
                    >
                      <option value="return">{tx('রিটার্ন', 'Return')}</option>
                      <option value="exchange">{tx('এক্সচেঞ্জ', 'Exchange')}</option>
                    </select>
                  </div>
                  <div>
                    <label className={ADMIN_LABEL_CLASS} htmlFor="manual-reason">
                      {tx('কারণ', 'Reason')}
                    </label>
                    <select
                      id="manual-reason"
                      value={manualReason}
                      onChange={(event) => setManualReason(event.target.value)}
                      className={ADMIN_INPUT_CLASS}
                    >
                      {RETURN_REASONS.map((reason) => (
                        <option key={reason.key} value={reason.key}>
                          {reasonLabel(reason.key, isEn)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {manualType === 'exchange' && (
                  <div>
                    <label className={ADMIN_LABEL_CLASS} htmlFor="manual-exchange">
                      {tx('কোন পণ্য দিতে হবে', 'Replacement item')}
                    </label>
                    <input
                      id="manual-exchange"
                      value={manualExchangeNote}
                      onChange={(event) => setManualExchangeNote(event.target.value)}
                      className={ADMIN_INPUT_CLASS}
                      placeholder={tx('যেমন: একই পণ্য L সাইজ', 'e.g. same product in size L')}
                    />
                  </div>
                )}

                <div>
                  <label className={ADMIN_LABEL_CLASS} htmlFor="manual-note">
                    {tx('নোট (ঐচ্ছিক)', 'Note (optional)')}
                  </label>
                  <textarea
                    id="manual-note"
                    value={manualNote}
                    onChange={(event) => setManualNote(event.target.value)}
                    rows={2}
                    className={ADMIN_INPUT_CLASS}
                  />
                </div>
              </>
            )}
          </div>
        </AdminModal>
      )}
    </div>
  )
}

export default AdminReturns
