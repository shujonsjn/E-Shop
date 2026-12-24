import { useEffect, useState } from 'react'
import { useSettings } from '../../context/SettingsContext'
import {
  Plus,
  Trash2,
  AlertTriangle,
  Download,
  Megaphone,
  TicketPercent,
  Mail,
  Pencil,
  RefreshCw,
} from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import {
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
  AdminSectionHeader,
} from '../../components/admin/AdminUI'
import {
  deleteNewsletterSubscriber,
  fetchNewsletterSubscribers,
} from '../../services/newsletter'
import { useAdminLang } from '../i18n/AdminLanguage'
import { formatTaka } from '../constants/orderStatus'
import ConfirmCallPanel from './AdminConfirmCall'

const emptyCoupon = {
  code: '',
  discountType: 'percent',
  discountValue: '',
  minOrder: '',
  expiryDate: '',
}

const csvCell = (value) => {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const AdminMarketing = () => {
  const { settings, saveSettingsNow, addCoupon, updateCoupon, deleteCoupon } = useSettings()
  const { lang } = useAdminLang()
  const locale = lang === 'en' ? 'en-GB' : 'bn-BD'
  const [showCouponModal, setShowCouponModal] = useState(false)
  const [editingCoupon, setEditingCoupon] = useState(null)
  const [couponForm, setCouponForm] = useState(emptyCoupon)
  const [subscribers, setSubscribers] = useState([])
  const [subscribersLoaded, setSubscribersLoaded] = useState(false)
  const [subscribersLoading, setSubscribersLoading] = useState(true)
  const [subscribersError, setSubscribersError] = useState('')
  const [deletingId, setDeletingId] = useState(null)

  const loadSubscribers = async () => {
    setSubscribersLoading(true)
    const result = await fetchNewsletterSubscribers()
    setSubscribers(result.rows)
    setSubscribersLoaded(true)
    setSubscribersLoading(false)
    setSubscribersError(
      result.ok
        ? ''
        : 'নিউজলেটার তালিকা লোড করা যায়নি। Supabase-এ supabase/newsletter.sql চালানো হয়েছে কিনা দেখুন।'
    )
  }

  useEffect(() => {
    loadSubscribers()
  }, [])

  const handleDeleteSubscriber = async (row) => {
    if (!window.confirm(`এই ইমেইলটি তালিকা থেকে মুছবেন?\n${row.email}`)) return
    setDeletingId(row.id)
    const result = await deleteNewsletterSubscriber(row.id)
    setDeletingId(null)
    if (result.ok) {
      setSubscribers((prev) => prev.filter((item) => item.id !== row.id))
      toast.success('সাবস্ক্রাইবার মুছে ফেলা হয়েছে')
    } else {
      toast.error('সাবস্ক্রাইবার মোছা যায়নি')
    }
  }

  const downloadSubscribers = () => {
    const lines = [
      ['email', 'source', 'created_at'].join(','),
      ...subscribers.map((row) =>
        [row.email, row.source || '', row.created_at || ''].map(csvCell).join(',')
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const coupons = Array.isArray(settings.coupons) ? settings.coupons : []

  const isExpired = (coupon) => {
    if (!coupon?.expiryDate) return false
    const expiry = new Date(coupon.expiryDate)
    if (Number.isNaN(expiry.getTime())) return false
    return expiry < new Date(new Date().toDateString())
  }

  const closeCouponModal = () => {
    setShowCouponModal(false)
    setEditingCoupon(null)
    setCouponForm(emptyCoupon)
  }

  const openAddCoupon = () => {
    setEditingCoupon(null)
    setCouponForm(emptyCoupon)
    setShowCouponModal(true)
  }

  const openEditCoupon = (coupon) => {
    setEditingCoupon(coupon)
    setCouponForm({
      code: coupon.code || '',
      discountType: coupon.discountType === 'fixed' ? 'fixed' : 'percent',
      discountValue: String(coupon.discountValue ?? ''),
      minOrder: String(coupon.minOrder ?? ''),
      expiryDate: coupon.expiryDate || '',
    })
    setShowCouponModal(true)
  }

  const handleCouponSubmit = (e) => {
    e.preventDefault()
    const code = couponForm.code.trim().toUpperCase()
    if (!code) {
      toast.error('কুপন কোড দিতে হবে')
      return
    }
    if (
      coupons.some(
        (c) =>
          String(c.code || '').toUpperCase() === code &&
          (!editingCoupon || c.id !== editingCoupon.id)
      )
    ) {
      toast.error('এই কুপন কোডটি আগে থেকেই আছে')
      return
    }
    const rawValue = Number(couponForm.discountValue)
    if (!Number.isFinite(rawValue) || rawValue <= 0) {
      toast.error('০-এর চেয়ে বড় ছাড়ের পরিমাণ দিন')
      return
    }
    if (couponForm.discountType === 'percent' && rawValue > 100) {
      toast.error('শতকরা ছাড় ১০০%-এর বেশি হতে পারবে না')
      return
    }
    const payload = {
      code,
      discountType: couponForm.discountType,
      discountValue: Math.round(rawValue),
      minOrder: Number(couponForm.minOrder || 0),
      expiryDate: couponForm.expiryDate,
    }
    if (editingCoupon) {
      updateCoupon(editingCoupon.id, payload)
      toast.success('কুপন আপডেট হয়েছে — সেভ করতে ভুলবেন না')
    } else {
      addCoupon(payload)
      toast.success('কুপন যোগ হয়েছে — সেভ করতে ভুলবেন না')
    }
    closeCouponModal()
  }

  return (
    <div>
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />
      <AdminPageHeader
        icon={Megaphone}
        title="মার্কেটিং"
        description="ডিসকাউন্ট কুপন ও নিউজলেটার সাবস্ক্রাইবার এক জায়গা থেকে পরিচালনা করুন"
      />

      {/* Coupons */}
      <AdminPanel className="mb-6 overflow-hidden">
        <div className="border-b border-gray-100 p-4 sm:p-5">
          <AdminSectionHeader
            title="কুপন"
            description="কুপন তৈরি করলে কাস্টমার কার্ট বা চেকআউটে কোড বসিয়ে ছাড় পাবে। এখানে না থাকা কোনো ডেমো কুপন কাজ করবে না।"
            actions={
              <button type="button" onClick={openAddCoupon} className={ADMIN_BTN_PRIMARY}>
                <Plus size={17} />
                কুপন তৈরি করুন
              </button>
            }
          />
        </div>
        {coupons.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">কোড</th>
                  <th className="px-5 py-3">ছাড়</th>
                  <th className="px-5 py-3">সর্বনিম্ন অর্ডার</th>
                  <th className="px-5 py-3">মেয়াদ</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {coupons.map((coupon) => (
                  <tr key={coupon.id} className="transition hover:bg-orange-50/30">
                    <td className="px-5 py-3.5">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-gray-900" data-no-i18n>
                          {coupon.code}
                        </span>
                        {isExpired(coupon) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-red-200">
                            <AlertTriangle size={11} /> মেয়াদ শেষ
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-sm font-medium text-gray-800">
                      {coupon.discountType === 'percent'
                        ? `${coupon.discountValue}%`
                        : formatTaka(coupon.discountValue)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-600">
                      {formatTaka(coupon.minOrder || 0)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-600">
                      {coupon.expiryDate || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCoupon(coupon)}
                          className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                          title="কুপন এডিট"
                          aria-label={`${coupon.code} কুপন এডিট করুন`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                'এই কুপনটি মুছে ফেলবেন? যারা আগে কোডটি বসিয়েছে তারা চেকআউটে ছাড় পাবে না।'
                              )
                            ) {
                              deleteCoupon(coupon.id)
                              toast.success('কুপন মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
                            }
                          }}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                          title="কুপন মুছুন"
                          aria-label={`${coupon.code} কুপন মুছুন`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AdminEmptyState
            icon={TicketPercent}
            title="এখনো কোনো কুপন নেই"
            description="“কুপন তৈরি করুন” চেপে একটি ডিসকাউন্ট কোড বানান।"
            action={
              <button type="button" onClick={openAddCoupon} className={ADMIN_BTN_PRIMARY}>
                <Plus size={17} />
                কুপন তৈরি করুন
              </button>
            }
          />
        )}
      </AdminPanel>

      {/* Order confirmation auto-call (Twilio IVR) */}
      <ConfirmCallPanel />

      {/* Newsletter subscribers */}
      <AdminPanel className="overflow-hidden">
        <div className="border-b border-gray-100 p-4 sm:p-5">
          <AdminSectionHeader
            title="নিউজলেটার সাবস্ক্রাইবার"
            description="যারা ফুটারের সাবস্ক্রাইব ফর্মে ইমেইল দিয়েছেন তাঁদের তালিকা।"
            actions={
              <button
                type="button"
                onClick={downloadSubscribers}
                disabled={subscribers.length === 0}
                className={ADMIN_BTN_SECONDARY}
              >
                <Download size={17} />
                CSV ডাউনলোড
              </button>
            }
          />
        </div>

        {subscribersError && (
          <div className="mx-4 mt-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 sm:mx-5 sm:flex-row sm:items-center sm:justify-between">
            <p>{subscribersError}</p>
            <button
              type="button"
              onClick={loadSubscribers}
              disabled={subscribersLoading}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
            >
              <RefreshCw size={13} className={subscribersLoading ? 'animate-spin' : ''} />
              আবার চেষ্টা করুন
            </button>
          </div>
        )}

        {subscribers.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">ইমেইল</th>
                  <th className="px-5 py-3">তারিখ</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {subscribers.map((row) => (
                  <tr key={row.id} className="transition hover:bg-orange-50/30">
                    <td className="px-5 py-3 text-sm font-medium text-gray-800" data-no-i18n>
                      {row.email}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-sm text-gray-500">
                      {row.created_at
                        ? new Date(row.created_at).toLocaleString(locale, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })
                        : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleDeleteSubscriber(row)}
                          disabled={deletingId === row.id}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600 disabled:opacity-40`}
                          title="সাবস্ক্রাইবার মুছুন"
                          aria-label={`${row.email} মুছুন`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : subscribersLoading ? (
          <div className="py-12 text-center text-sm text-gray-500">লোড হচ্ছে…</div>
        ) : !subscribersLoaded || subscribersError ? null : (
          <AdminEmptyState
            icon={Mail}
            title="কোনো সাবস্ক্রাইবার নেই"
            description="কেউ এখনো ফুটার ফর্মে ইমেইল দেয়নি।"
          />
        )}
      </AdminPanel>

      <AdminModal
        open={showCouponModal}
        onClose={closeCouponModal}
        icon={TicketPercent}
        title={editingCoupon ? 'কুপন এডিট' : 'কুপন তৈরি করুন'}
        subtitle="কোড, ছাড়ের পরিমাণ ও মেয়াদ ঠিক করুন"
        maxWidth="max-w-md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeCouponModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="coupon-form" className={ADMIN_BTN_PRIMARY}>
              {editingCoupon ? 'আপডেট করুন' : 'তৈরি করুন'}
            </button>
          </div>
        }
      >
        <form id="coupon-form" onSubmit={handleCouponSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>কুপন কোড</label>
            <input
              type="text"
              value={couponForm.code}
              onChange={(e) =>
                setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })
              }
              className={`${ADMIN_INPUT_CLASS} font-mono uppercase`}
              placeholder="EID2026"
              required
            />
            <p className="mt-1 text-xs text-gray-500">
              কাস্টমার কার্ট বা চেকআউটে এই কোডটি লিখবে। শুধু ইংরেজি অক্ষর ও সংখ্যা।
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={ADMIN_LABEL_CLASS}>ধরন</label>
              <select
                value={couponForm.discountType}
                onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="percent">শতকরা (%)</option>
                <option value="fixed">নির্দিষ্ট টাকা</option>
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>
                {couponForm.discountType === 'percent' ? 'ছাড় (%)' : 'ছাড় (৳)'}
              </label>
              <input
                type="number"
                value={couponForm.discountValue}
                onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })}
                className={ADMIN_INPUT_CLASS}
                min="1"
                max={couponForm.discountType === 'percent' ? 100 : undefined}
                required
              />
            </div>
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>সর্বনিম্ন অর্ডার (৳)</label>
            <input
              type="number"
              value={couponForm.minOrder}
              onChange={(e) => setCouponForm({ ...couponForm, minOrder: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              min="0"
              placeholder="0 = কোনো সীমা নেই"
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>মেয়াদ শেষের তারিখ</label>
            <input
              type="date"
              value={couponForm.expiryDate}
              onChange={(e) => setCouponForm({ ...couponForm, expiryDate: e.target.value })}
              className={ADMIN_INPUT_CLASS}
            />
            <p className="mt-1 text-xs text-gray-500">
              খালি রাখলে কুপন মুছে ফেলার আগ পর্যন্ত চালু থাকবে।
            </p>
          </div>
        </form>
      </AdminModal>
    </div>
  )
}

export default AdminMarketing
