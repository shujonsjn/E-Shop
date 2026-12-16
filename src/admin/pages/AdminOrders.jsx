import { useState } from 'react'
import { Eye, Printer, Trash2, RefreshCw, Loader2, CheckCircle2, XCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { useSettings } from '../../context/SettingsContext'
import { printDeliveryInvoice } from '../../utils/invoice'
import AutoSaveNote from '../../components/admin/AutoSaveNote'
import { forwardOrderToResellerHub } from '../../services/resellerhub'

// Neutral inline placeholder — never a bundled demo photo.
const IMAGE_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="#f3f4f6"/><path d="M14 32l7-8 5 5 4-4 4 7z" fill="#d1d5db"/><circle cx="18" cy="17" r="3" fill="#d1d5db"/></svg>'
  )

// Stored status values must stay English (they are shared with the storefront
// and the database). Only the option label is Bengali.
const statusOptions = ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled']

const statusLabels = {
  Pending: 'অপেক্ষমাণ',
  Confirmed: 'কনফার্মড',
  Packed: 'প্যাক করা হয়েছে',
  Shipped: 'শিপড',
  'Out for Delivery': 'ডেলিভারির পথে',
  Delivered: 'ডেলিভারি সম্পন্ন',
  Cancelled: 'বাতিল',
}

const AdminOrders = () => {
  const { orders, updateOrderStatus, updateOrderDetails, deleteOrder, markSupplierOrder } = useAuth()
  const { settings } = useSettings()
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [forwarding, setForwarding] = useState('')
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

  // Orders can arrive from older devices, from the cloud or from a migration
  // with missing optional fields. Never let one partial row blank the page.
  const paymentLabel = (order) => {
    const method = order?.paymentMethod
    if (!method) return '—'
    return method === 'cod' ? 'ক্যাশ অন ডেলিভারি' : String(method).toUpperCase()
  }

  const paymentLabelLong = (order) => {
    const method = order?.paymentMethod
    if (!method) return '—'
    return method === 'cod' ? 'ক্যাশ অন ডেলিভারি' : String(method).toUpperCase()
  }

  const formatDate = (value) => {
    if (!value) return '—'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB')
  }

  const getStatusColor = (status) => {
    const colors = {
      'Pending': 'bg-yellow-100 text-yellow-800',
      'Confirmed': 'bg-blue-100 text-blue-800',
      'Packed': 'bg-purple-100 text-purple-800',
      'Shipped': 'bg-indigo-100 text-indigo-800',
      'Out for Delivery': 'bg-orange-100 text-orange-800',
      'Delivered': 'bg-green-100 text-green-800',
      'Cancelled': 'bg-red-100 text-red-800'
    }
    return colors[status] || 'bg-gray-100 text-gray-800'
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">অর্ডার</h1>
          <p className="text-gray-500 mt-1">কাস্টমারদের অর্ডার দেখুন ও পরিচালনা করুন</p>
        </div>
      </div>
      <AutoSaveNote className="mb-6">
        স্ট্যাটাস বদলালেই সাথে সাথে সেভ হয়। অর্ডার মুছে ফেলা আর ফেরানো যায় না; শিপমেন্টের
        আগের অর্ডার মুছলে স্টক নিজে থেকে ফিরে যায়।
      </AutoSaveNote>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">অর্ডার আইডি</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">কাস্টমার</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">মোট</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">সাপ্লায়ার</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">পেমেন্ট</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">স্ট্যাটাস</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">তারিখ</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">কাজ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {orders.map((order) => (
              <tr key={order.id}>
                <td className="px-6 py-4 text-gray-900">#{order.id}</td>
                <td className="px-6 py-4">
                  <div>
                    <p className="text-gray-900">{order.userName || order.shippingAddress?.fullName || 'অতিথি'}</p>
                    <p className="text-sm text-gray-500">
                      {order.userEmail || order.shippingAddress?.phone || order.phone || ''}
                    </p>
                  </div>
                </td>
                <td className="px-6 py-4 text-gray-900">
                  ৳{order.total ?? 0}
                  {Number(order.manualDiscount) > 0 && (
                    <span className="block text-[11px] font-medium text-[#EF4A23]">
                      −৳{Number(order.manualDiscount).toLocaleString('en-US')} ছাড়
                    </span>
                  )}
                </td>
                <td className="px-6 py-4">{supplierStatus(order)}</td>
                <td className="px-6 py-4 text-gray-600">{paymentLabel(order)}</td>
                <td className="px-6 py-4">
                  <select
                    value={order.status}
                    onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                    className={`px-2 py-1 rounded text-sm font-medium ${getStatusColor(order.status)}`}
                  >
                    {statusOptions.map((status) => (
                      <option key={status} value={status}>
                        {statusLabels[status] || status}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-6 py-4 text-gray-600">{formatDate(order.createdAt)}</td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => openOrder(order)}
                      className="text-blue-600 hover:text-blue-800"
                      title="অর্ডার দেখুন"
                    >
                      <Eye size={18} />
                    </button>
                    <button
                      onClick={() => handlePrintInvoice(order)}
                      className="text-gray-700 hover:text-gray-900"
                      title="ইনভয়েস প্রিন্ট করুন"
                    >
                      <Printer size={18} />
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
                      className="text-red-600 hover:text-red-800"
                      title="অর্ডার মুছুন"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {orders.length === 0 && (
          <div className="text-center py-8 text-gray-500">এখনো কোনো অর্ডার নেই</div>
        )}
      </div>

      {selectedOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-xl font-bold text-gray-900">{`অর্ডারের বিস্তারিত - #${selectedOrder.id}`}</h2>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePrintInvoice(selectedOrder)}
                    className="flex items-center bg-gray-900 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-gray-700 transition"
                    title="ইনভয়েস প্রিন্ট করুন"
                  >
                    <Printer size={16} className="mr-1.5" />
                    ইনভয়েস প্রিন্ট
                  </button>
                  <button onClick={() => setSelectedOrder(null)} className="text-gray-500 hover:text-gray-700" aria-label="বন্ধ করুন">
                    ✕
                  </button>
                </div>
              </div>
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold text-gray-900 mb-2">কাস্টমারের তথ্য</h3>
                  <div className="bg-gray-50 p-3 rounded space-y-1 text-sm">
                    <p><span className="font-medium">নাম:</span> {selectedOrder.shippingAddress?.fullName || selectedOrder.userName || '—'}</p>
                    <p><span className="font-medium">মোবাইল:</span> {selectedOrder.shippingAddress?.phone || selectedOrder.phone || '—'}</p>
                    {selectedOrder.shippingAddress?.division && <p><span className="font-medium">বিভাগ:</span> {selectedOrder.shippingAddress.division}</p>}
                    {selectedOrder.shippingAddress?.district && <p><span className="font-medium">জেলা:</span> {selectedOrder.shippingAddress.district}</p>}
                    {selectedOrder.shippingAddress?.upazila && <p><span className="font-medium">থানা/উপজেলা:</span> {selectedOrder.shippingAddress.upazila}</p>}
                    {!selectedOrder.shippingAddress?.division && selectedOrder.shippingAddress?.city && <p><span className="font-medium">শহর:</span> {selectedOrder.shippingAddress.city}</p>}
                    <p><span className="font-medium">ঠিকানা:</span> {selectedOrder.shippingAddress?.address || '—'}</p>
                    {selectedOrder.deliverySlot && (
                      <p><span className="font-medium">পছন্দের ডেলিভারি সময়:</span> {selectedOrder.deliverySlot}</p>
                    )}
                    {selectedOrder.orderNotes && (
                      <p><span className="font-medium">নোট:</span> {selectedOrder.orderNotes}</p>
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
                          <p className="text-gray-900 font-medium">{item.name}</p>
                          <p className="text-sm text-gray-500">
                            {item.size ? `সাইজ: ${item.size} | ` : ''}
                            {item.color ? `কালার: ${item.color} | ` : ''}
                            পরিমাণ: {item.quantity || 1}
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
                    <p><span className="font-medium">পেমেন্ট মেথড:</span> {paymentLabelLong(selectedOrder)}</p>
                    <p><span className="font-medium">সাবটোটাল:</span> ৳{selectedOrder.subtotal ?? 0}</p>
                    {Number(selectedOrder.discount) > 0 && (
                      <p className="text-emerald-700">
                        <span className="font-medium">কুপন ছাড়{selectedOrder.couponCode ? ` (${selectedOrder.couponCode})` : ''}:</span>{' '}
                        − ৳{Number(selectedOrder.discount).toLocaleString('en-US')}
                      </p>
                    )}
                    {Number(selectedOrder.manualDiscount) > 0 && (
                      <p className="text-[#EF4A23]">
                        <span className="font-medium">
                          ছাড়
                          {selectedOrder.manualDiscountReason ? ` (${selectedOrder.manualDiscountReason})` : ''}:
                        </span>{' '}
                        − ৳{Number(selectedOrder.manualDiscount).toLocaleString('en-US')}
                      </p>
                    )}
                    <p><span className="font-medium">ডেলিভারি চার্জ:</span> ৳{selectedOrder.deliveryCharge ?? 0}</p>
                    <p className="font-bold"><span className="font-medium">মোট:</span> ৳{selectedOrder.total ?? 0}</p>
                    {selectedOrder.paymentMethod !== 'cod' && selectedOrder.paymentDetails && (
                      <>
                        <p><span className="font-medium">প্রেরকের নম্বর:</span> {selectedOrder.paymentDetails.senderNumber}</p>
                        <p><span className="font-medium">ট্রানজেকশন আইডি:</span> {selectedOrder.paymentDetails.transactionId}</p>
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
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminOrders
