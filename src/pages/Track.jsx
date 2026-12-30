import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  CheckCircle2,
  Circle,
  Clock,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  Search,
  Truck,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import SafeImage from '../components/SafeImage'
import { Breadcrumbs, StatusBadge, formatTaka } from '../components/ui'
import OrderReturns from '../components/OrderReturns'
import ReturnRequestModal from '../components/ReturnRequestModal'
import { useAuth } from '../context/AuthContext'
import { useSettings } from '../context/SettingsContext'
import { useLanguage } from '../i18n/LanguageContext'
import { trackOrderRemote } from '../services/commerce'
import { isValidBdPhone, samePhone } from '../utils/phone'
import { variantLabel } from '../utils/variants'
import { canRequestReturn, returnDaysLeft } from '../utils/returns'

const STEPS = ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered']

const Track = () => {
  const { orderId: routeOrderId } = useParams()
  const {
    getOrderById,
    cancelOrder,
    cancelOrderByPhone,
    requestReturn,
    cancelReturnRequest,
    user,
  } = useAuth()
  const { settings } = useSettings()
  const { t, tx, isBn } = useLanguage()

  const [input, setInput] = useState(routeOrderId || '')
  const [phone, setPhone] = useState('')
  const [order, setOrder] = useState(null)
  const [searched, setSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  // True when the order was found in the cloud with id + phone, i.e. it was
  // placed on another device and the visitor proved ownership.
  const [verifiedByPhone, setVerifiedByPhone] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [cancelingReturnId, setCancelingReturnId] = useState('')

  useEffect(() => {
    if (!routeOrderId) return
    const found = getOrderById(routeOrderId)
    if (found) {
      setOrder(found)
      setSearched(true)
      // The local copy holds the order, but only the cloud knows the latest
      // status the admin set. Refresh it silently when we can.
      const storedPhone = found.shippingAddress?.phone || ''
      if (storedPhone) {
        trackOrderRemote(found.id, storedPhone).then(({ order: remote }) => {
          if (remote) {
            setOrder(remote)
            setVerifiedByPhone(true)
          }
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeOrderId])

  const handleSearch = async (e) => {
    e.preventDefault()
    const key = input.trim().replace(/^#/, '')
    if (!key) {
      toast.error(tx('Enter your order ID', 'আপনার অর্ডার আইডি দিন'))
      return
    }
    const typedPhone = phone.trim()
    if (typedPhone && !isValidBdPhone(typedPhone)) {
      toast.error(tx('Enter a valid mobile number (01XXXXXXXXX)', 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'))
      return
    }
    const local = getOrderById(key)

    if (local) {
      const storedPhone = String(local.shippingAddress?.phone || '')
      if (typedPhone && !samePhone(storedPhone, typedPhone)) {
        setOrder(null)
        setVerifiedByPhone(false)
        setSearched(true)
        return
      }
      // Prefer the cloud copy so the timeline reflects the admin's latest
      // status, not whatever was cached at checkout time.
      const phoneForLookup = typedPhone || storedPhone
      if (phoneForLookup) {
        setSearching(true)
        const { order: remote } = await trackOrderRemote(local.id, phoneForLookup)
        setSearching(false)
        if (remote) {
          setOrder(remote)
          setVerifiedByPhone(true)
          setSearched(true)
          return
        }
      }
      setOrder(local)
      setVerifiedByPhone(false)
      setSearched(true)
      return
    }

    // Not in this browser: look it up in the cloud, but only with the phone
    // number used at checkout so orders cannot be enumerated.
    if (!typedPhone) {
      toast.error(
        tx(
          'Enter the phone number you used at checkout',
          'অর্ডারের সময় যে ফোন নম্বর দিয়েছিলেন সেটি দিন'
        )
      )
      return
    }

    setSearching(true)
    const { order: remote } = await trackOrderRemote(key, typedPhone)
    setSearching(false)
    setOrder(remote)
    setVerifiedByPhone(Boolean(remote))
    setSearched(true)
  }

  const canCancel =
    order &&
    !['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(order.status) &&
    (verifiedByPhone || (user && String(order.userId) === String(user.id)))

  const handleCancel = async () => {
    if (!order) return
    if (!window.confirm(tx('Cancel this order?', 'এই অর্ডারটি বাতিল করবেন?'))) return

    // Admin cancellations go through the authenticated update.
    if (user?.role === 'admin') {
      if (cancelOrder(order.id)) setOrder((prev) => ({ ...prev, status: 'Cancelled' }))
      return
    }

    // Everyone else cancels through the id + phone RPC so the cloud row (and
    // therefore the admin panel) actually changes.
    const phoneUsed = order.shippingAddress?.phone || ''
    if (phoneUsed) {
      const remoteOk = await cancelOrderByPhone(order.id, phoneUsed)
      if (remoteOk) {
        cancelOrder(order.id)
        setOrder((prev) => ({ ...prev, status: 'Cancelled' }))
        return
      }
    }

    // Offline / pre-migration fallback: keep the local copy consistent.
    if (cancelOrder(order.id)) setOrder((prev) => ({ ...prev, status: 'Cancelled' }))
  }

  const verifiedOwner = Boolean(
    order &&
      (verifiedByPhone ||
        (user && order.userId && String(order.userId) === String(user.id)) ||
        user?.role === 'admin')
  )
  const canReturn = Boolean(order && verifiedOwner && canRequestReturn(order))
  const returnDays = order?.status === 'Delivered' ? returnDaysLeft(order) : null

  const handleSubmitReturn = async (payload) => {
    if (!order) return { ok: false }
    const result = await requestReturn(order.id, payload, {
      phone: order.shippingAddress?.phone || phone.trim(),
      order,
    })
    if (result?.ok && result.order) setOrder(result.order)
    return result
  }

  const handleCancelReturn = async (ret) => {
    if (!order || !ret?.id) return
    const ok = window.confirm(
      tx('Cancel this return/exchange request?', 'এই রিটার্ন / এক্সচেঞ্জ অনুরোধটি বাতিল করবেন?')
    )
    if (!ok) return
    setCancelingReturnId(String(ret.id))
    try {
      const result = await cancelReturnRequest(order.id, ret.id, {
        phone: order.shippingAddress?.phone || phone.trim(),
        order,
      })
      if (result?.ok && result.order) setOrder(result.order)
    } finally {
      setCancelingReturnId('')
    }
  }

  const history = order?.statusHistory || []
  const currentStep = order ? STEPS.indexOf(order.status) : -1
  const cancelled = order?.status === 'Cancelled'

  return (
    <div className="container-gb py-4">
      <Breadcrumbs
        items={[
          { label: t('common.home'), to: '/' },
          { label: t('track.title') },
        ]}
      />

      <div className="mx-auto max-w-3xl">
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-r from-brand-light to-white px-5 py-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand text-white">
              <Truck size={24} />
            </span>
            <h1 className="mt-3 text-xl font-bold text-ink sm:text-2xl">{t('track.title')}</h1>
            <p className="mt-1 text-xs text-ink-muted sm:text-sm">{t('track.subtitle')}</p>
          </div>

          <form onSubmit={handleSearch} className="grid gap-2.5 border-t border-gray-100 p-4 sm:grid-cols-[1fr_180px_auto]">
            <div>
              <label htmlFor="orderId" className="label text-xs">
                {t('track.orderId')}
              </label>
              <input
                id="orderId"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={tx('e.g. 1760000000000', 'যেমন ১৭৬০০০০০০০০০০')}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="phone" className="label text-xs">
                {t('track.phone')}
              </label>
              <input
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="input"
                type="tel"
              />
              <p className="mt-1 text-[10px] leading-4 text-ink-muted">
                {tx(
                  'Required if the order was placed on another device.',
                  'অন্য ডিভাইসে অর্ডার করলে ফোন নম্বরটি দিন।'
                )}
              </p>
            </div>
            <button type="submit" className="btn-primary self-end py-2.5" disabled={searching}>
              <Search size={16} />
              {searching ? tx('Searching…', 'খোঁজা হচ্ছে…') : t('track.trackOrder')}
            </button>
          </form>
        </div>

        {searched && !order && (
          <div className="card mt-4 p-8 text-center">
            <XCircle size={44} className="mx-auto text-red-300" />
            <h2 className="mt-3 text-lg font-bold text-ink">{t('track.orderNotFound')}</h2>
            <p className="mt-1.5 text-sm text-ink-muted">{t('track.orderNotFoundSub')}</p>
            <p className="mt-3 text-[11px] text-gray-500">
              {tx(
                'Tip: use the same browser and phone number you used at checkout. Ordered on another device? Enter the phone number too.',
                'টিপস: যে ব্রাউজার ও ফোন নম্বর দিয়ে অর্ডার করেছেন, সেটি ব্যবহার করুন। অন্য ডিভাইস থেকে অর্ডার করলে ফোন নম্বরও দিন।'
              )}
            </p>
            <Link to="/shop" className="btn-outline mt-4">
              {t('common.continueShopping')}
            </Link>
          </div>
        )}

        {order && (
          <div className="mt-4 space-y-4">
            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-cream/70 px-4 py-3">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                    {t('track.orderId')}
                  </p>
                  <p className="text-base font-extrabold text-ink">#{order.id}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10.5px] text-ink-muted">{t('track.orderDate')}</p>
                  <p className="text-xs font-semibold text-ink">
                    {new Date(order.createdAt).toLocaleString()}
                  </p>
                </div>
                <StatusBadge
                  status={order.status}
                  label={t(`status.${order.status}`)}
                  className="text-[11px]"
                />
              </div>

              {/* Timeline */}
              <div className="p-4 sm:p-5">
                <h2 className="mb-4 text-sm font-bold text-ink">{t('track.timeline')}</h2>

                {cancelled ? (
                  <div className="flex items-start gap-3 rounded-md bg-red-50 p-3 text-red-700">
                    <XCircle size={18} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="text-[13px] font-bold">
                        {tx('This order was cancelled', 'এই অর্ডারটি বাতিল করা হয়েছে')}
                      </p>
                      <p className="mt-0.5 text-[11.5px]">
                        {history.find((h) => h.status === 'Cancelled')?.date
                          ? new Date(history.find((h) => h.status === 'Cancelled').date).toLocaleString()
                          : ''}
                      </p>
                    </div>
                  </div>
                ) : (
                  <ol className="relative ml-1 space-y-5 border-l-2 border-dashed border-gray-200 pl-6">
                    {STEPS.map((step, index) => {
                      const done = currentStep >= index
                      const active = currentStep === index
                      const entry = history.find((h) => h.status === step)
                      return (
                        <li key={step} className="relative">
                          <span
                            className={`absolute -left-[35px] grid h-6 w-6 place-items-center rounded-full border-2 ${
                              done
                                ? 'border-brand bg-brand text-white'
                                : 'border-gray-200 bg-white text-gray-300'
                            }`}
                          >
                            {done ? <CheckCircle2 size={14} /> : <Circle size={8} />}
                          </span>
                          <p
                            className={`text-[13px] font-bold ${
                              active ? 'text-brand' : done ? 'text-ink' : 'text-gray-400'
                            }`}
                          >
                            {t(`status.${step}`)}
                          </p>
                          {entry?.date && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-ink-muted">
                              <Clock size={10} />
                              {new Date(entry.date).toLocaleString()}
                            </p>
                          )}
                          {active && !entry?.date && (
                            <p className="mt-0.5 text-[11px] text-ink-muted">
                              {tx('In progress', 'চলমান')}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}

                {!cancelled && order.status !== 'Delivered' && (
                  <p className="mt-4 rounded-md bg-cream/70 px-3 py-2 text-[11.5px] text-ink-muted">
                    {tx(
                      'Estimated delivery: 1–2 working days inside Dhaka, 2–3 working days outside Dhaka.',
                      'আনুমানিক ডেলিভারি: ঢাকার ভিতরে ১–২ কর্মদিবস, বাইরে ২–৩ কর্মদিবস।'
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="card p-4">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <MapPin size={15} className="text-brand" />
                  {t('track.deliveryAddress')}
                </h2>
                <div className="mt-2 space-y-0.5 text-[12.5px] leading-6 text-ink-muted">
                  <p className="font-semibold text-ink">{order.shippingAddress?.fullName}</p>
                  <p>
                    {[
                      order.shippingAddress?.address,
                      order.shippingAddress?.upazila,
                      order.shippingAddress?.district,
                      order.shippingAddress?.division,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  {order.shippingAddress?.phone && (
                    <p className="inline-flex items-center gap-1">
                      <Phone size={12} /> {order.shippingAddress.phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="card p-4">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <Package size={15} className="text-brand" />
                  {t('track.paymentMethod')}
                </h2>
                <p className="mt-2 text-[12.5px] text-ink-muted">
                  {order.paymentMethod === 'bkash'
                    ? t('checkout.bkash')
                    : order.paymentMethod === 'nagad'
                      ? t('checkout.nagad')
                      : t('checkout.cod')}
                </p>
                <div className="mt-3 space-y-1 border-t border-gray-100 pt-2 text-[12.5px]">
                  <div className="flex justify-between text-ink-muted">
                    <span>{t('cart.subtotal')}</span>
                    <span>{formatTaka(order.subtotal)}</span>
                  </div>
                  {order.discount > 0 && (
                    <div className="flex justify-between text-success">
                      <span>{tx('Discount', 'ছাড়')}</span>
                      <span>− {formatTaka(order.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-ink-muted">
                    <span>{t('cart.deliveryCharge')}</span>
                    <span>{formatTaka(order.deliveryCharge)}</span>
                  </div>
                  <div className="flex justify-between border-t border-gray-100 pt-1.5 text-sm font-bold text-ink">
                    <span>{t('cart.total')}</span>
                    <span className="text-brand">{formatTaka(order.total)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="card overflow-hidden">
              <h2 className="border-b border-gray-100 bg-cream/70 px-4 py-2.5 text-sm font-bold text-ink">
                {t('track.items')} ({(order.items || []).length})
              </h2>
              <ul className="divide-y divide-gray-100 px-4">
                {(order.items || []).map((item, index) => (
                  <li key={`${item.id}-${item.size || ''}-${item.color || ''}-${index}`} className="flex items-center gap-3 py-2.5">
                    <SafeImage
                      src={item.image}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/products/${item.slug}`}
                        className="line-clamp-1 text-[13px] font-semibold text-ink hover:text-brand"
                      >
                        {tx(item.name, item.name_bn)}
                      </Link>
                      {variantLabel(item, isBn) && (
                        <p className="text-[11px] font-semibold text-brand">{variantLabel(item, isBn)}</p>
                      )}
                      <p className="text-[11px] text-ink-muted">
                        {item.unit ? `${item.unit} · ` : ''}
                        {formatTaka(item.price)} × {item.quantity}
                      </p>
                    </div>
                    <span className="text-[13px] font-bold text-ink">
                      {formatTaka(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {(order.returns?.length > 0 || canReturn) && (
            <div className="card overflow-hidden">
              <OrderReturns
                order={order}
                cancelingId={cancelingReturnId}
                onCancel={verifiedOwner ? handleCancelReturn : undefined}
              />
              {canReturn && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-3">
                  <p className="text-[11.5px] text-ink-muted">
                    {returnDays === 0
                      ? tx('Last day to request a return or exchange.', 'রিটার্ন / এক্সচেঞ্জের শেষ দিন আজ।')
                      : tx(
                          `${returnDays ?? 7} days left to request a return or exchange.`,
                          `রিটার্ন / এক্সচেঞ্জের জন্য ${returnDays ?? 7} দিন বাকি।`
                        )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReturnOpen(true)}
                    className="btn-outline border-brand/30 bg-brand-light px-3 py-1.5 text-xs font-semibold text-brand-dark hover:bg-brand hover:text-white"
                  >
                    <RotateCcw size={14} />
                    {tx('Return / Exchange', 'রিটার্ন / এক্সচেঞ্জ')}
                  </button>
                </div>
              )}
            </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-100 bg-white px-4 py-3">
              <p className="text-[12px] text-ink-muted">
                {t('track.needHelp')}{' '}
                <a
                  href={`tel:${settings.callOrderNumber || settings.sitePhone || ''}`}
                  className="font-semibold text-brand hover:underline"
                >
                  {settings.callOrderNumber || settings.sitePhone || t('track.contact')}
                </a>
              </p>
              <div className="flex flex-wrap gap-2">
                {canCancel && (
                  <button type="button" onClick={handleCancel} className="btn-outline border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50">
                    <XCircle size={14} />
                    {tx('Cancel order', 'অর্ডার বাতিল')}
                  </button>
                )}
                <Link to="/shop" className="btn-outline px-3 py-1.5 text-xs">
                  {t('common.continueShopping')}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {returnOpen && order && (
        <ReturnRequestModal
          order={order}
          onClose={() => setReturnOpen(false)}
          onSubmit={handleSubmitReturn}
        />
      )}
    </div>
  )
}

export default Track
