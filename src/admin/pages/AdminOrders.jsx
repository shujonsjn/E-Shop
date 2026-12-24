import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  Loader2,
  PhoneCall,
  PhoneOutgoing,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { printDeliveryInvoice } from '../../utils/invoice'
import AutoSaveNote from '../../components/admin/AutoSaveNote'
import {
  ADMIN_ICON_BTN,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminPanel,
} from '../../components/admin/AdminUI'
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_STYLES,
  formatTaka,
  paymentMethodLabel,
} from '../constants/orderStatus'
import { forwardOrderToResellerHub } from '../../services/resellerhub'
import { callOrderNow } from '../../services/confirmCall'

const CALL_STATUS_META = {
  calling: { label: 'কল হচ্ছে…', className: 'bg-blue-50 text-blue-700 ring-blue-200' },
  confirmed: { label: 'কলে কনফার্ম', className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  declined: { label: 'কলে বাতিল', className: 'bg-red-50 text-red-700 ring-red-200' },
  transferred: { label: 'হেল্পলাইনে', className: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  no_answer: { label: 'ধরেনি', className: 'bg-amber-50 text-amber-800 ring-amber-200' },
  failed: { label: 'কল ব্যর্থ', className: 'bg-red-50 text-red-700 ring-red-200' },
}

const formatCallTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Neutral inline placeholder — never a bundled demo photo.
const IMAGE_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#f3f4f6"/><path d="M14 32l7-8 5 5 4-4 4 7z" fill="#d1d5db"/><circle cx="18" cy="17" r="3" fill="#d1d5db"/></svg>'
  )

const AdminOrders = () => {
  const {
    orders,
    updateOrderStatus,
    updateOrderDetails,
    deleteOrder,
    markSupplierOrder,
    refreshOrders,
  } = useAuth()
  const { settings } = useSettings()
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [forwarding, setForwarding] = useState('')
  const [callingId, setCallingId] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  // Manual discount + note drafts for the order that is open in the modal.
  const [discountDraft, setDiscountDraft] = useState('')
  const [deliveryDraft, setDeliveryDraft] = useState('')
  const [discountReason, setDiscountReason] = useState('')
  const [noteDraft, setNoteDraft] = useState('')

  const openOrder = (order) => {
    setSelectedOrder(order)
    setDiscountDraft(order?.manualDiscount ? String(order.manualDiscount) : '')
    setDeliveryDraft(
      order?.deliveryCharge !== undefined && order?.deliveryCharge !== null
        ? String(order.deliveryCharge)
        : ''
    )
    setDiscountReason(order?.manualDiscountReason || '')
    setNoteDraft(order?.adminNote || '')
  }

  const subtotalOf = (order) => {
    if (!order) return 0
    if (Number.isFinite(Number(order.subtotal))) return Number(order.subtotal)
    return (order.items || []).reduce(
      (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
      0
    )
  }

  const saveAdjustments = () => {
    if (!selectedOrder) return
    const subtotal = subtotalOf(selectedOrder)
    const coupon = Number(selectedOrder.discount) || 0
    const delivery = Math.max(0, Number(deliveryDraft) || 0)
    const manualDiscount = Math.max(0, Math.min(Number(discountDraft) || 0, subtotal))
    const total = Math.max(0, subtotal - coupon - manualDiscount + delivery)
    const updated = updateOrderDetails(selectedOrder.id, {
      subtotal,
      deliveryCharge: delivery,
      manualDiscount,
      manualDiscountReason: manualDiscount > 0 ? discountReason.trim() : '',
      adminNote: noteDraft.trim(),
      total,
    })
    if (updated) {
      setSelectedOrder(updated)
      toast.success('ছাড়, ডেলিভারি ও নোট সেভ হয়েছে')
    }
  }

  const handleForwardOrder = async (order) => {
    if (!order || forwarding) return
    setForwarding(String(order.id))
    try {
      const result = await forwardOrderToResellerHub(order, { admin: true })
      if (result.ok && result.supplierOrder) {
        markSupplierOrder(order.id, result.supplierOrder)
        setSelectedOrder((prev) =>
          prev && String(prev.id) === String(order.id)
            ? { ...prev, supplierOrder: result.supplierOrder }
            : prev
        )
        toast.success('ResellerHub-এ অর্ডার পাঠানো হয়েছে')
        return
      }
      if (result.code === 'mixed_order') {
        toast.error('এই অর্ডারে ResellerHub-এর বাইরের পণ্য আছে — ম্যানুয়ালি পাঠাতে হবে')
      } else if (result.code === 'prepaid_waiting') {
        toast.error('পেমেন্ট যাচাইয়ের পর পাঠাতে হবে')
      } else if (result.code === 'not_configured') {
        toast.error('Vercel-এ RESELLERHUB_API_KEY যোগ করা হয়নি')
      } else {
        toast.error(result.message || 'ResellerHub-এ অর্ডার পাঠানো যায়নি')
      }
    } catch (error) {
      toast.error(error?.message || 'ResellerHub-এ অর্ডার পাঠানো যায়নি')
    } finally {
      setForwarding('')
    }
  }

  const handleCallNow = async (order) => {
    if (!order || callingId) return
    setCallingId(String(order.id))
    try {
      const result = await callOrderNow(order.id)
      if (result.ok) {
        toast.success('কল শুরু হয়েছে — কাস্টমার ফোন ধরার অপেক্ষা করুন')
        refreshOrders?.().catch(() => {})
        return
      }
      if (result.code === 'in_progress') {
        toast.error('এই অর্ডারে এখনই একটি কল চলছে')
      } else if (result.code === 'not_pending') {
        toast.error('শুধু Pending অর্ডারে কল করা যায়')
      } else if (result.code === 'already_resolved') {
        toast.error('এই অর্ডারের কল ইতিমধ্যে সম্পন্ন হয়েছে')
      } else if (
        result.code === 'not_configured' ||
        result.code === 'twilio_not_configured'
      ) {
        toast.error(result.message || 'Twilio সেট করা হয়নি')
      } else if (result.code === 'bad_phone') {
        toast.error('এই অর্ডারের ফোন নম্বর সঠিক নয়')
      } else {
        toast.error(result.message || 'কল করা যায়নি')
      }
    } finally {
      setCallingId('')
    }
  }

  const callStatusBadge = (order) => {
    const call = order?.confirmCall
    if (!call || typeof call !== 'object' || !call.status) {
      return <span className="text-[11px] text-gray-400">—</span>
    }
    const helplineFailed =
      call.status === 'transferred' &&
      call.helplineStatus &&
      !['dialing', 'connected'].includes(call.helplineStatus)
    const meta = helplineFailed
      ? { label: 'হেল্পলাইন ধরেনি', className: 'bg-amber-50 text-amber-800 ring-amber-200' }
      : CALL_STATUS_META[call.status] ||
        { label: call.status, className: 'bg-gray-50 text-gray-600 ring-gray-200' }
    const attempts = Number(call.attempts) || 0
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${meta.className}`}
        title={
          call.lastAttemptAt
            ? `শেষ চেষ্টা: ${formatCallTime(call.lastAttemptAt)}${attempts ? ` · চেষ্টা ${attempts}` : ''}`
            : undefined
        }
      >
        {call.status === 'calling' ? (
          <Loader2 size={11} className="animate-spin" />
        ) : (
          <PhoneCall size={11} />
        )}
        {meta.label}
        {attempts > 0 ? <span className="opacity-70">· {attempts}</span> : null}
      </span>
    )
  }

  const supplierStatus = (order) => {
    const status = order?.supplierOrder?.status
    if (status === 'placed') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-700">
          <CheckCircle2 size={11} /> ResellerHub
        </span>
      )
    }
    if (status === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
          <XCircle size={11} /> ব্যর্থ
        </span>
      )
    }
    return <span className="text-[11px] text-gray-400">—</span>
  }

  const handlePrintInvoice = (order) => {
    if (!order) return
    const opened = printDeliveryInvoice(order, settings)
    if (!opened) {
      toast.error('ইনভয়েস উইন্ডো খোলা যায়নি। ব্রাউজারের পপ-আপ অনুমতি দিন।')
    }
  }

  const paymentLabel = (order) => paymentMethodLabel(order?.paymentMethod)

  const formatDate = (value) => {
    if (!value) return '—'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB')
  }

  const filteredOrders = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false
      if (!needle) return true
      return [
        order.id,
        order.userName,
        order.shippingAddress?.fullName,
        order.shippingAddress?.phone,
        order.phone,
        order.userEmail,
        order.paymentMethod,
        order.status,
      ]
        .filter((value) => value !== undefined && value !== null && value !== '')
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [orders, query, statusFilter])

  const filtersActive = statusFilter !== 'all' || Boolean(query.trim())

  // Keep the open order modal in sync with realtime order updates (IVR result,
  // manual call state, admin status change).
  useEffect(() => {
    if (!selectedOrder) return
    const fresh = orders.find((order) => String(order.id) === String(selectedOrder.id))
    if (fresh && fresh !== selectedOrder) setSelectedOrder(fresh)
  }, [orders, selectedOrder])

  const callInfo =
    selectedOrder?.confirmCall && typeof selectedOrder.confirmCall === 'object'
      ? selectedOrder.confirmCall
      : {}
  const callMaxAttempts = Number(settings.confirmCall?.maxAttempts) || 3
  const callLog = Array.isArray(callInfo.log) ? callInfo.log.slice(-8).reverse() : []

  return (
    <div>
      <AdminPageHeader
        icon={ClipboardList}
        title="অর্ডার"
        description="কাস্টমারদের অর্ডার দেখুন, স্ট্যাটাস বদলান ও প্রয়োজন অনুযায়ী ছাড় বা নোট যোগ করুন"
      />
      <AutoSaveNote className="mb-5">
        স্ট্যাটাস বদলালেই সাথে সাথে সেভ হয়। অর্ডার মুছে ফেলা আর ফেরানো যায় না; শিপমেন্টের
        আগের অর্ডার মুছলে স্টক নিজে থেকে ফিরে যায়।
      </AutoSaveNote>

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
              onChange={(event) => setQuery(event.target.value)}
              placeholder="অর্ডার নম্বর, নাম বা মোবাইল খুঁজুন…"
              aria-label="অর্ডার নম্বর, নাম বা মোবাইল খুঁজুন"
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
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="স্ট্যাটাস অনুযায়ী দেখুন"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20"
            >
              <option value="all">সব স্ট্যাটাস</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ORDER_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
            {filtersActive && (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setStatusFilter('all')
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#EF4A23] transition hover:bg-orange-50"
              >
                সব ফিল্টার মুছুন
              </button>
            )}
            <span className="ml-auto whitespace-nowrap text-xs text-gray-500 sm:ml-1">
              {orders.length === 0
                ? 'মোট ০টি অর্ডার'
                : filtersActive
                  ? `${filteredOrders.length.toLocaleString('en-US')} / ${orders.length.toLocaleString('en-US')}টি অর্ডার`
                  : `মোট ${orders.length.toLocaleString('en-US')}টি অর্ডার`}
            </span>
          </div>
        </div>

        {filteredOrders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px]">
              <thead className="bg-gray-50/80">
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <th className="px-5 py-3">অর্ডার আইডি</th>
                  <th className="px-5 py-3">কাস্টমার</th>
                  <th className="px-5 py-3">মোট</th>
                  <th className="px-5 py-3">সাপ্লায়ার</th>
                  <th className="px-5 py-3">কনফার্ম কল</th>
                  <th className="px-5 py-3">পেমেন্ট</th>
                  <th className="px-5 py-3">স্ট্যাটাস</th>
                  <th className="px-5 py-3">তারিখ</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="transition hover:bg-orange-50/30">
                    <td className="whitespace-nowrap px-5 py-4 font-semibold text-gray-900">
                      #{order.id}
                    </td>
                    <td className="px-5 py-4">
                      <div>
                        <p className="font-medium text-gray-900">
                          {order.userName || order.shippingAddress?.fullName ? (
                            <span data-no-i18n>
                              {order.userName || order.shippingAddress?.fullName}
                            </span>
                          ) : (
                            'অতিথি'
                          )}
                        </p>
                        <p className="mt-0.5 text-sm text-gray-500" data-no-i18n>
                          {order.shippingAddress?.phone || order.phone || order.userEmail || '—'}
                        </p>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 font-semibold text-gray-900">
                      {formatTaka(order.total)}
                      {Number(order.manualDiscount) > 0 && (
                        <span className="block text-[11px] font-medium text-[#EF4A23]">
                          −{formatTaka(order.manualDiscount)} ছাড়
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4">{supplierStatus(order)}</td>
                    <td className="px-5 py-4">{callStatusBadge(order)}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                      {paymentLabel(order)}
                    </td>
                    <td className="px-5 py-4">
                      <select
                        value={order.status}
                        onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                        aria-label={`অর্ডার #${order.id}-এর স্ট্যাটাস`}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/30 ${
                          ORDER_STATUS_STYLES[order.status] ||
                          'bg-gray-50 text-gray-700 ring-gray-200'
                        }`}
                      >
                        {ORDER_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {ORDER_STATUS_LABELS[status] || status}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                      {formatDate(order.createdAt)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openOrder(order)}
                          className={`${ADMIN_ICON_BTN} text-blue-600 hover:bg-blue-50 hover:text-blue-700`}
                          title="অর্ডার দেখুন"
                          aria-label={`অর্ডার #${order.id} দেখুন`}
                        >
                          <Eye size={17} />
                        </button>
                        <button
                          onClick={() => handlePrintInvoice(order)}
                          className={`${ADMIN_ICON_BTN} text-gray-600 hover:text-gray-900`}
                          title="ইনভয়েস প্রিন্ট করুন"
                          aria-label={`অর্ডার #${order.id}-এর ইনভয়েস প্রিন্ট করুন`}
                        >
                          <Printer size={17} />
                        </button>
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                `অর্ডার #${order.id} মুছে ফেলবেন? এটি আর ফেরানো যাবে না। শিপমেন্টের আগের অর্ডারের স্টক নিজে থেকে ফিরে যাবে।`
                              )
                            ) {
                              deleteOrder(order.id)
                            }
                          }}
                          className={`${ADMIN_ICON_BTN} text-red-600 hover:bg-red-50 hover:text-red-700`}
                          title="অর্ডার মুছুন"
                          aria-label={`অর্ডার #${order.id} মুছুন`}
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
        ) : orders.length === 0 ? (
          <AdminEmptyState
            icon={ShoppingBag}
            title="এখনো কোনো অর্ডার নেই"
            description="কাস্টমার অর্ডার করলে সেটি এখানেই দেখা যাবে।"
          />
        ) : (
          <AdminEmptyState
            icon={Search}
            title="কোনো অর্ডার মেলেনি"
            description="অন্য নাম, মোবাইল নম্বর বা স্ট্যাটাস দিয়ে খুঁজে দেখুন।"
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setStatusFilter('all')
                }}
                className="rounded-lg bg-[#EF4A23] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
              >
                সব ফিল্টার মুছুন
              </button>
            }
          />
        )}
      </AdminPanel>

      {selectedOrder && (
        <AdminModal
          open
          onClose={() => setSelectedOrder(null)}
          icon={ClipboardList}
          title={`অর্ডারের বিস্তারিত - #${selectedOrder.id}`}
          subtitle={`${paymentLabel(selectedOrder)} · ${formatTaka(selectedOrder.total)}`}
          maxWidth="max-w-3xl"
          headerActions={
            <button
              type="button"
              onClick={() => handlePrintInvoice(selectedOrder)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
              title="ইনভয়েস প্রিন্ট করুন"
            >
              <Printer size={14} />
              ইনভয়েস প্রিন্ট
            </button>
          }
        >
          <div className="space-y-5">
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">কাস্টমারের তথ্য</h3>
                  <div className="bg-gray-50 p-3 rounded space-y-1 text-sm">
                    <p><span className="font-medium">নাম:</span> <span data-no-i18n>{selectedOrder.shippingAddress?.fullName || selectedOrder.userName || '—'}</span></p>
                    <p><span className="font-medium">মোবাইল:</span> <span data-no-i18n>{selectedOrder.shippingAddress?.phone || selectedOrder.phone || '—'}</span></p>
                    {selectedOrder.shippingAddress?.division && <p><span className="font-medium">বিভাগ:</span> <span data-no-i18n>{selectedOrder.shippingAddress.division}</span></p>}
                    {selectedOrder.shippingAddress?.district && <p><span className="font-medium">জেলা:</span> <span data-no-i18n>{selectedOrder.shippingAddress.district}</span></p>}
                    {selectedOrder.shippingAddress?.upazila && <p><span className="font-medium">থানা/উপজেলা:</span> <span data-no-i18n>{selectedOrder.shippingAddress.upazila}</span></p>}
                    {!selectedOrder.shippingAddress?.division && selectedOrder.shippingAddress?.city && <p><span className="font-medium">শহর:</span> <span data-no-i18n>{selectedOrder.shippingAddress.city}</span></p>}
                    <p><span className="font-medium">ঠিকানা:</span> <span data-no-i18n>{selectedOrder.shippingAddress?.address || '—'}</span></p>
                    {selectedOrder.deliverySlot && (
                      <p><span className="font-medium">পছন্দের ডেলিভারি সময়:</span> <span data-no-i18n>{selectedOrder.deliverySlot}</span></p>
                    )}
                    {selectedOrder.orderNotes && (
                      <p><span className="font-medium">নোট:</span> <span className="whitespace-pre-wrap break-words" data-no-i18n>{selectedOrder.orderNotes}</span></p>
                    )}
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">পণ্য</h3>
                  <div className="space-y-2">
                    {(selectedOrder.items || []).map((item, index) => (
                      <div key={`${item.id ?? index}-${item.size || ''}-${item.color || ''}`} className="flex gap-3 bg-gray-50 p-3 rounded">
                        <img
                          src={item.image || IMAGE_PLACEHOLDER}
                          alt={item.name || 'পণ্য'}
                          className="w-12 h-12 object-cover rounded"
                          onError={(event) => {
                            event.currentTarget.src = IMAGE_PLACEHOLDER
                          }}
                        />
                        <div className="flex-1">
                          <p className="text-gray-900 font-medium" data-no-i18n>{item.name}</p>
                          <p className="text-sm text-gray-500">
                            {item.size ? <>সাইজ: <span data-no-i18n>{item.size}</span> | </> : ''}
                            {item.color ? <>কালার: <span data-no-i18n>{item.color}</span> | </> : ''}
                            পরিমাণ: <span data-no-i18n>{item.quantity || 1}</span>
                          </p>
                        </div>
                        <span className="text-gray-900">
                          ৳{(item.price || 0) * (item.quantity || 1)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">পেমেন্টের তথ্য</h3>
                  <div className="bg-gray-50 p-3 rounded space-y-1 text-sm">
                    <p><span className="font-medium">পেমেন্ট মেথড:</span> {paymentLabel(selectedOrder)}</p>
                    <p><span className="font-medium">সাবটোটাল:</span> ৳{selectedOrder.subtotal ?? 0}</p>
                    {Number(selectedOrder.discount) > 0 && (
                      <p className="text-emerald-700">
                        <span className="font-medium">কুপন ছাড়{selectedOrder.couponCode ? <> (<span data-no-i18n>{selectedOrder.couponCode}</span>)</> : ''}:</span>{' '}
                        − ৳{Number(selectedOrder.discount).toLocaleString('en-US')}
                      </p>
                    )}
                    {Number(selectedOrder.manualDiscount) > 0 && (
                      <p className="text-[#EF4A23]">
                        <span className="font-medium">
                          ছাড়
                          {selectedOrder.manualDiscountReason ? <> (<span data-no-i18n>{selectedOrder.manualDiscountReason}</span>)</> : ''}:
                        </span>{' '}
                        − ৳{Number(selectedOrder.manualDiscount).toLocaleString('en-US')}
                      </p>
                    )}
                    <p><span className="font-medium">ডেলিভারি চার্জ:</span> ৳{selectedOrder.deliveryCharge ?? 0}</p>
                    <p className="font-bold"><span className="font-medium">মোট:</span> ৳{selectedOrder.total ?? 0}</p>
                    {selectedOrder.paymentMethod !== 'cod' && selectedOrder.paymentDetails && (
                      <>
                        <p><span className="font-medium">প্রেরকের নম্বর:</span> <span data-no-i18n>{selectedOrder.paymentDetails.senderNumber}</span></p>
                        <p><span className="font-medium">ট্রানজেকশন আইডি:</span> <span data-no-i18n>{selectedOrder.paymentDetails.transactionId}</span></p>
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">ছাড়, ডেলিভারি ও নোট</h3>
                  <div className="rounded-lg border border-orange-200 bg-orange-50/50 p-3">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block text-sm">
                        <span className="font-medium text-gray-800">ছাড়</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={discountDraft}
                          onChange={(event) => setDiscountDraft(event.target.value)}
                          placeholder="0"
                          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-orange-100"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-gray-800">ডেলিভারি চার্জ (৳)</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={deliveryDraft}
                          onChange={(event) => setDeliveryDraft(event.target.value)}
                          placeholder="0"
                          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-orange-100"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-gray-800">ছাড়ের কারণ (ঐচ্ছিক)</span>
                        <input
                          type="text"
                          value={discountReason}
                          onChange={(event) => setDiscountReason(event.target.value)}
                          placeholder="যেমন: ছোট প্যাকেজ, গ্রাহক সম্মতি"
                          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-orange-100"
                        />
                      </label>
                    </div>
                    <label className="mt-3 block text-sm">
                      <span className="font-medium text-gray-800">ইনভয়েস নোট (ঐচ্ছিক)</span>
                      <textarea
                        rows={2}
                        value={noteDraft}
                        onChange={(event) => setNoteDraft(event.target.value)}
                        placeholder="এই নোটটি প্রিন্ট হওয়া ইনভয়েসের “নোট” ঘরে দেখাবে"
                        className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-orange-100"
                      />
                    </label>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-gray-600">
                        নতুন সর্বমোট:{' '}
                        <b className="text-gray-900">
                          ৳
                          {Math.max(
                            0,
                            subtotalOf(selectedOrder) -
                              (Number(selectedOrder.discount) || 0) -
                              Math.max(0, Math.min(Number(discountDraft) || 0, subtotalOf(selectedOrder))) +
                              Math.max(0, Number(deliveryDraft) || 0)
                          ).toLocaleString('en-US')}
                        </b>
                        <span className="ml-1 text-gray-500">(সাবটোটাল − ছাড় + ডেলিভারি)</span>
                      </p>
                      <button
                        type="button"
                        onClick={saveAdjustments}
                        className="inline-flex items-center rounded-lg bg-[#EF4A23] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#d63f1b]"
                      >
                        সেভ করুন
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
                      সেভ করলে ইনভয়েসে ছাড় ও ডেলিভারি চার্জ এবং নোট দেখাবে, আর কাস্টমারের
                      অর্ডার পেজেও নতুন মোট দেখাবে।
                    </p>
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">ResellerHub সাপ্লায়ার</h3>
                  <div className="rounded bg-gray-50 p-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">স্ট্যাটাস:</span>
                      {supplierStatus(selectedOrder)}
                    </p>
                    {selectedOrder.supplierOrder?.reference && (
                      <p className="mt-1 text-xs text-gray-500">
                        রেফারেন্স: {selectedOrder.supplierOrder.reference}
                      </p>
                    )}
                    {selectedOrder.supplierOrder?.message && (
                      <p className="mt-1 text-xs text-red-600">{selectedOrder.supplierOrder.message}</p>
                    )}
                    <p className="mt-2 text-[11px] leading-5 text-gray-500">
                      COD অর্ডার অটোমেটিক পাঠানো হয়। bKash/Nagad অর্ডার পেমেন্ট যাচাইয়ের পর
                      নিচের বাটন দিয়ে পাঠান। শুধু ResellerHub-এর পণ্য থাকলে পাঠানো যাবে।
                    </p>
                    <p className="mt-1 text-[11px] leading-5 text-amber-700">
                      অ্যাডমিন প্যানেল খোলা থাকলে নতুন COD অর্ডার নিজে থেকেই ResellerHub-এ
                      পাঠানো হয় এবং স্ট্যাটাস ক্লাউডে সেভ হয়। ব্যর্থ বা প্রিপেইড অর্ডার
                      এই বাটন দিয়ে আবার পাঠাতে পারেন।
                    </p>
                    <button
                      type="button"
                      onClick={() => handleForwardOrder(selectedOrder)}
                      disabled={Boolean(forwarding)}
                      className="mt-2 inline-flex items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
                    >
                      {forwarding === String(selectedOrder.id) ? (
                        <Loader2 size={14} className="mr-1.5 animate-spin" />
                      ) : (
                        <RefreshCw size={14} className="mr-1.5" />
                      )}
                      {selectedOrder.supplierOrder?.status === 'placed'
                        ? 'আবার পাঠান'
                        : 'ResellerHub-এ পাঠান'}
                    </button>
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">কনফার্ম কল (Twilio IVR)</h3>
                  <div className="space-y-2 rounded bg-gray-50 p-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">স্ট্যাটাস:</span>
                      {callStatusBadge(selectedOrder)}
                      {callInfo.attempts ? (
                        <span className="text-xs text-gray-500">
                          চেষ্টা {callInfo.attempts}/{callMaxAttempts}
                        </span>
                      ) : null}
                    </p>
                    {callInfo.lastAttemptAt ? (
                      <p className="text-xs text-gray-500">
                        শেষ চেষ্টা:{' '}
                        <span data-no-i18n>{formatCallTime(callInfo.lastAttemptAt)}</span>
                        {callInfo.nextAttemptAt ? (
                          <>
                            {' '}
                            · পরের চেষ্টা:{' '}
                            <span data-no-i18n>{formatCallTime(callInfo.nextAttemptAt)}</span>
                          </>
                        ) : null}
                        {callInfo.exhausted ? ' · আর অটো-কল হবে না' : ''}
                      </p>
                    ) : null}
                    {callInfo.status === 'transferred' ? (
                      <p className="text-xs text-gray-500">
                        হেল্পলাইন:{' '}
                        <span data-no-i18n>
                          {callInfo.helplineStatus === 'connected'
                            ? 'কথা হয়েছে'
                            : callInfo.helplineStatus === 'dialing'
                              ? 'কল হচ্ছে…'
                              : callInfo.helplineStatus || '—'}
                        </span>
                      </p>
                    ) : null}
                    {callLog.length > 0 ? (
                      <ul className="space-y-0.5 rounded-lg bg-white p-2 text-[11px] text-gray-500 ring-1 ring-gray-200">
                        {callLog.map((entry, index) => (
                          <li
                            key={`${entry.at || ''}-${index}`}
                            className="flex flex-wrap gap-x-2"
                          >
                            <span className="font-mono text-gray-400" data-no-i18n>
                              {formatCallTime(entry.at)}
                            </span>
                            <span className="font-medium text-gray-700" data-no-i18n>
                              {entry.event}
                            </span>
                            {entry.detail ? (
                              <span className="text-gray-500" data-no-i18n>
                                {entry.detail}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="text-[11px] leading-5 text-gray-500">
                      ১ = কনফার্ম (অর্ডার Confirmed), ২ = বাতিল (Cancelled), ৩ = হেল্পলাইনে
                      কানেক্ট। “এখন কল করুন” চাপলে সময়সীমা ও চেষ্টার সীমা না মেনেই কল যাবে।
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCallNow(selectedOrder)}
                      disabled={
                        callingId === String(selectedOrder.id) ||
                        selectedOrder.status !== 'Pending' ||
                        ['confirmed', 'declined', 'transferred'].includes(callInfo.status)
                      }
                      className="inline-flex items-center rounded-lg bg-[#EF4A23] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#d63f1b] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {callingId === String(selectedOrder.id) ? (
                        <Loader2 size={14} className="mr-1.5 animate-spin" />
                      ) : (
                        <PhoneOutgoing size={14} className="mr-1.5" />
                      )}
                      এখন কল করুন
                    </button>
                  </div>
                </div>
              </div>
        </AdminModal>
      )}
    </div>
  )
}

export default AdminOrders
