// Stored status values stay English because the storefront and database share
// them. Labels are Bengali UI text and are translated by AdminLanguage in EN.
export const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
]

export const ORDER_STATUS_LABELS = {
  Pending: 'অপেক্ষমাণ',
  Confirmed: 'কনফার্মড',
  Packed: 'প্যাক করা হয়েছে',
  Shipped: 'শিপড',
  'Out for Delivery': 'ডেলিভারির পথে',
  Delivered: 'ডেলিভারি সম্পন্ন',
  Cancelled: 'বাতিল হয়েছে',
}

export const ORDER_STATUS_STYLES = {
  Pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  Confirmed: 'bg-blue-50 text-blue-800 ring-blue-200',
  Packed: 'bg-purple-50 text-purple-800 ring-purple-200',
  Shipped: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  'Out for Delivery': 'bg-orange-50 text-orange-800 ring-orange-200',
  Delivered: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  Cancelled: 'bg-red-50 text-red-800 ring-red-200',
}

// Payment methods are stored in lowercase, but they are brand names; never
// uppercase them into "BKASH" or "NAGAD".
export const paymentMethodLabel = (method) => {
  const value = String(method || '').trim().toLowerCase()
  if (!value) return '—'
  if (value === 'cod') return 'ক্যাশ অন ডেলিভারি'
  if (value === 'bkash') return 'bKash'
  if (value === 'nagad') return 'Nagad'
  if (value === 'rocket') return 'Rocket'
  return String(method).trim()
}

export const formatTaka = (value) => `৳${(Number(value) || 0).toLocaleString('en-US')}`
