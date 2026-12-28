import { useEffect, useMemo, useState } from 'react'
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
  CalendarDays,
  Copy,
  BadgePercent,
  PhoneCall,
  Loader2,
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
  AdminStatCard,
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

const isCouponExpired = (coupon) => {
  if (!coupon?.expiryDate) return false
  const expiry = new Date(coupon.expiryDate)
  if (Number.isNaN(expiry.getTime())) return false
  return expiry < new Date(new Date().toDateString())
}

const formatExpiry = (value, locale) => {
  if (!value) return ''
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

const AdminMarketing = () => {
  const { settings, saveSettingsNow, addCoupon, updateCoupon, deleteCoupon } = useSettings()
  const { lang, t } = useAdminLang()
  const locale = lang === 'en' ? 'en-GB' : 'bn-BD'
  const [activeTab, setActiveTab] = useState('coupons')
  const [showCouponModal, setShowCouponModal] = useState(false)
  const [editingCoupon, setEditingCoupon] = useState(null)
  const [couponForm, setCouponForm] = useState(emptyCoupon)
  const [couponFilter, setCouponFilter] = useState('all')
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

  const coupons = useMemo(
    () => (Array.isArray(settings.coupons) ? settings.coupons : []),
    [settings.coupons]
  )

  const couponStats = useMemo(() => {
    let expired = 0
    coupons.forEach((coupon) => {
      if (isCouponExpired(coupon)) expired += 1
    })
    return { all: coupons.length, expired, active: coupons.length - expired }
  }, [coupons])

  const visibleCoupons = useMemo(() => {
    if (couponFilter === 'expired') return coupons.filter(isCouponExpired)
    if (couponFilter === 'active') return coupons.filter((coupon) => !isCouponExpired(coupon))
    return coupons
  }, [coupons, couponFilter])

  const confirmCallEnabled = settings?.confirmCall?.enabled === true

  const couponPreview = useMemo(() => {
    const value = Number(couponForm.discountValue)
    if (!Number.isFinite(value) || value <= 0) return '—'
    if (couponForm.discountType === 'percent') return `${Math.min(100, value)}% ${t('ছাড়')}`
    return `${formatTaka(value)} ${t('ছাড়')}`
  }, [couponForm.discountValue, couponForm.discountType, t])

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

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code)
      toast.success('কুপন কোড কপি হয়েছে')
    } catch {
      toast.error('কপি করা যায়নি')
    }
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

  const couponTabs = [
    { key: 'all', label: t('সব'), count: couponStats.all },
    { key: 'active', label: t('সক্রিয়'), count: couponStats.active },
    { key: 'expired', label: t('মেয়াদোত্তীর্ণ'), count: couponStats.expired },
  ]

  const marketingTabs = [
    { key: 'coupons', label: 'কুপন', icon: TicketPercent },
    { key: 'confirm-call', label: 'অর্ডার কনফার্ম কল (Twilio IVR)', icon: PhoneCall },
    { key: 'subscribers', label: 'নিউজলেটার সাবস্ক্রাইবার', icon: Mail },
  ]

  const tabBadge = (key) => {
    if (key === 'coupons') return couponStats.all.toLocaleString('en-US')
    if (key === 'subscribers') {
      return subscribersLoading ? '…' : subscribers.length.toLocaleString('en-US')
    }
    return t(confirmCallEnabled ? 'চালু' : 'বন্ধ')
  }

  return (
    <div>
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />
      <AdminPageHeader
        icon={Megaphone}
        title="মার্কেটিং"
        description="কুপন, অর্ডার কনফার্ম কল ও নিউজলেটার সাবস্ক্রাইবার — উপরের ট্যাব থেকে আলাদা আলাদা পরিচালনা করুন"
        actions={
          activeTab === 'coupons' ? (
            <button type="button" onClick={openAddCoupon} className={ADMIN_BTN_PRIMARY}>
              <Plus size={17} />
              কুপন তৈরি করুন
            </button>
          ) : null
        }
      />

      {/* Section tabs — one section is shown at a time */}
      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm">
        <div
          role="tablist"
          aria-label={t('মার্কেটিং সেকশন')}
          className="flex flex-col gap-1 sm:flex-row sm:items-stretch"
        >
          {marketingTabs.map((tab) => {
            const Icon = tab.icon
            const selected = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`marketing-tab-${tab.key}`}
                aria-selected={selected}
                aria-controls={`marketing-panel-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${
                  selected
                    ? 'bg-[#EF4A23] text-white shadow-sm'
                    : 'text-gray-600 hover:bg-orange-50 hover:text-gray-900'
                }`}
              >
                <Icon size={16} className="shrink-0" />
                <span className="truncate">{t(tab.label)}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold leading-none ${
                    selected ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {tabBadge(tab.key)}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {activeTab === 'coupons' ? (
        <div
          role="tabpanel"
          id="marketing-panel-coupons"
          aria-labelledby="marketing-tab-coupons"
        >
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <AdminStatCard
              icon={TicketPercent}
              tone="brand"
              label="মোট কুপন"
              value={couponStats.all.toLocaleString('en-US')}
              hint={`${couponStats.active} ${t('সক্রিয়')} · ${couponStats.expired} ${t('মেয়াদোত্তীর্ণ')}`}
            />
            <AdminStatCard
              icon={BadgePercent}
              tone="green"
              label="সক্রিয় কুপন"
              value={couponStats.active.toLocaleString('en-US')}
              hint="চেকআউটে ছাড় দিচ্ছে"
            />
          </div>

          {/* Coupons */}
          <AdminPanel className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 bg-gradient-to-r from-orange-50/80 via-white to-white p-4 sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#EF4A23] shadow-sm ring-1 ring-orange-100">
              <TicketPercent size={19} />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-gray-900">কুপন</h2>
              <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-gray-500">
                কুপন তৈরি করলে কাস্টমার কার্ট বা চেকআউটে কোড বসিয়ে ছাড় পাবে। এখানে না থাকা কোনো
                ডেমো কুপন কাজ করবে না।
              </p>
            </div>
          </div>
        </div>

        {coupons.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 sm:px-5">
            <div
              className="inline-flex rounded-lg bg-gray-100 p-1"
              role="tablist"
              aria-label={t('কুপন ফিল্টার')}
            >
              {couponTabs.map((tab) => {
                const selected = couponFilter === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setCouponFilter(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'bg-white text-gray-900 shadow-sm ring-1 ring-gray-200'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        selected
                          ? 'bg-orange-50 text-[#EF4A23]'
                          : 'bg-gray-200/70 text-gray-600'
                      }`}
                    >
                      {tab.count.toLocaleString('en-US')}
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-gray-500">
              {visibleCoupons.length.toLocaleString('en-US')} {t('টি কুপন দেখানো হচ্ছে')}
            </p>
          </div>
        )}

        {visibleCoupons.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">কোড</th>
                  <th className="px-5 py-3">ছাড়</th>
                  <th className="px-5 py-3">সর্বনিম্ন অর্ডার</th>
                  <th className="px-5 py-3">মেয়াদ</th>
                  <th className="px-5 py-3">স্ট্যাটাস</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleCoupons.map((coupon) => {
                  const expired = isCouponExpired(coupon)
                  const isPercent = coupon.discountType === 'percent'
                  return (
                    <tr key={coupon.id} className="transition hover:bg-orange-50/30">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-flex items-center rounded-lg border border-dashed border-orange-300 bg-orange-50/70 px-2.5 py-1 font-mono text-sm font-bold tracking-wide text-orange-950"
                            data-no-i18n
                          >
                            {coupon.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(coupon.code)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                            title="কুপন কোড কপি করুন"
                            aria-label={`${coupon.code} কুপন কোড কপি করুন`}
                          >
                            <Copy size={14} />
                          </button>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <p className="text-sm font-bold text-gray-900">
                          {isPercent
                            ? `${coupon.discountValue}%`
                            : formatTaka(coupon.discountValue)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-gray-500">
                          {isPercent ? t('শতকরা ছাড়') : t('নির্দিষ্ট ছাড়')}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-600">
                        {Number(coupon.minOrder) > 0 ? (
                          formatTaka(coupon.minOrder)
                        ) : (
                          <span className="text-gray-400">{t('কোনো সীমা নেই')}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-600">
                        {coupon.expiryDate ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays size={14} className="text-gray-400" />
                            {formatExpiry(coupon.expiryDate, locale)}
                          </span>
                        ) : (
                          <span className="text-gray-400">{t('মেয়াদ নেই')}</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        {expired ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">
                            <AlertTriangle size={12} />
                            {t('মেয়াদোত্তীর্ণ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            {t('সক্রিয়')}
                          </span>
                        )}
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
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : coupons.length > 0 ? (
          <AdminEmptyState
            icon={TicketPercent}
            title="এই ফিল্টারে কোনো কুপন নেই"
            description="অন্য ফিল্টার বেছে দেখুন অথবা নতুন কুপন তৈরি করুন।"
          />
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
        </div>
      ) : null}

      {activeTab === 'confirm-call' ? (
        <div
          role="tabpanel"
          id="marketing-panel-confirm-call"
          aria-labelledby="marketing-tab-confirm-call"
        >
          {/* Order confirmation auto-call (Twilio IVR) */}
          <ConfirmCallPanel />
        </div>
      ) : null}

      {activeTab === 'subscribers' ? (
        <div
          role="tabpanel"
          id="marketing-panel-subscribers"
          aria-labelledby="marketing-tab-subscribers"
        >
          {/* Newsletter subscribers */}
          <AdminPanel className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 bg-gradient-to-r from-orange-50/80 via-white to-white p-4 sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#EF4A23] shadow-sm ring-1 ring-orange-100">
              <Mail size={19} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-gray-900">নিউজলেটার সাবস্ক্রাইবার</h2>
                {subscribersLoaded && !subscribersLoading && (
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-600">
                    {subscribers.length.toLocaleString('en-US')}
                  </span>
                )}
              </div>
              <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-gray-500">
                যারা ফুটারের সাবস্ক্রাইব ফর্মে ইমেইল দিয়েছেন তাঁদের তালিকা।
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={loadSubscribers}
              disabled={subscribersLoading}
              className={ADMIN_BTN_SECONDARY}
              title="রিফ্রেশ"
              aria-label="রিফ্রেশ"
            >
              <RefreshCw size={16} className={subscribersLoading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={downloadSubscribers}
              disabled={subscribers.length === 0}
              className={ADMIN_BTN_SECONDARY}
            >
              <Download size={17} />
              CSV ডাউনলোড
            </button>
          </div>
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

        {subscribersLoading && subscribers.length === 0 ? (
          <div className="divide-y divide-gray-100">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3 px-5 py-4">
                <div className="h-9 w-9 animate-pulse rounded-full bg-gray-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/2 animate-pulse rounded bg-gray-100" />
                  <div className="h-2.5 w-1/4 animate-pulse rounded bg-gray-100" />
                </div>
              </div>
            ))}
          </div>
        ) : subscribers.length > 0 ? (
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
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-sm font-bold uppercase text-[#EF4A23] ring-1 ring-orange-100"
                          data-no-i18n
                        >
                          {String(row.email || '?').slice(0, 1)}
                        </span>
                        <span className="text-sm font-medium text-gray-800" data-no-i18n>
                          {row.email}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-500">
                      {row.created_at
                        ? new Date(row.created_at).toLocaleString(locale, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleDeleteSubscriber(row)}
                          disabled={deletingId === row.id}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600 disabled:opacity-40`}
                          title="সাবস্ক্রাইবার মুছুন"
                          aria-label={`${row.email} মুছুন`}
                        >
                          {deletingId === row.id ? (
                            <Loader2 size={16} className="animate-spin" />
                          ) : (
                            <Trash2 size={16} />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !subscribersLoaded || subscribersError ? null : (
          <AdminEmptyState
            icon={Mail}
            title="কোনো সাবস্ক্রাইবার নেই"
            description="কেউ এখনো ফুটার ফর্মে ইমেইল দেয়নি।"
          />
        )}
          </AdminPanel>
        </div>
      ) : null}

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
          <div className="rounded-xl border border-orange-100 bg-orange-50/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-700">
              প্রিভিউ
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span
                className="rounded-md border border-dashed border-orange-300 bg-white px-2 py-1 font-mono text-sm font-bold tracking-wide text-orange-950"
                data-no-i18n
              >
                {couponForm.code.trim().toUpperCase() || 'COUPON'}
              </span>
              <span className="text-sm font-bold text-[#EF4A23]">{couponPreview}</span>
            </div>
          </div>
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
