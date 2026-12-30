import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, MapPin, Package, RotateCcw, ShoppingBag, Star, XCircle } from 'lucide-react'
import SafeImage from '../components/SafeImage'
import { Breadcrumbs, EmptyState, StatusBadge, formatTaka } from '../components/ui'
import OrderReturns from '../components/OrderReturns'
import ReturnRequestModal from '../components/ReturnRequestModal'
import { useAuth } from '../context/AuthContext'
import { useReview } from '../context/ReviewContext'
import { useLanguage } from '../i18n/LanguageContext'
import { variantLabel } from '../utils/variants'
import { canRequestReturn, returnDaysLeft } from '../utils/returns'
import toast from 'react-hot-toast'

const reviewLink = (item) =>
  `/products/${item.slug || item.id || item.productId}?review=1#reviews`

const MyOrders = () => {
  const { user, getUserOrders, cancelOrder, refreshOrders, requestReturn, cancelReturnRequest } =
    useAuth()
  const { hasUserReviewed } = useReview()
  const navigate = useNavigate()
  const { t, tx, isBn } = useLanguage()
  const [returnOrder, setReturnOrder] = useState(null)
  const [cancelingReturnId, setCancelingReturnId] = useState('')

  useEffect(() => {
    if (user) refreshOrders()
    // Status refresh only needs to happen when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!user) {
    return (
      <div className="container-gb py-4">
        <Breadcrumbs items={[{ label: t('common.home'), to: '/' }, { label: t('account.orders') }]} />
        <div className="card mx-auto mt-6 max-w-lg">
          <EmptyState
            icon={Package}
            title={tx('Please sign in', 'সাইন ইন করুন')}
            subtitle={t('account.needLogin')}
            action={
              <Link to="/login" state={{ from: '/my/orders' }} className="btn-primary">
                {t('auth.login')}
              </Link>
            }
          />
        </div>
      </div>
    )
  }

  const orders = getUserOrders()

  const handleCancel = (orderId) => {
    if (window.confirm(tx('Cancel this order?', 'এই অর্ডারটি বাতিল করবেন?'))) {
      cancelOrder(orderId)
    }
  }

  const handleCancelReturn = async (order, ret) => {
    if (!ret?.id) return
    const ok = window.confirm(
      tx('Cancel this return/exchange request?', 'এই রিটার্ন / এক্সচেঞ্জ অনুরোধটি বাতিল করবেন?')
    )
    if (!ok) return
    setCancelingReturnId(String(ret.id))
    try {
      await cancelReturnRequest(order.id, ret.id, {
        phone: order.shippingAddress?.phone || order.phone || '',
        order,
      })
    } finally {
      setCancelingReturnId('')
    }
  }

  return (
    <div className="container-gb py-4">
      <Breadcrumbs items={[{ label: t('common.home'), to: '/' }, { label: t('account.orders') }]} />

      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">{t('account.orders')}</h1>
        <Link to="/account" className="text-[12px] font-semibold text-brand hover:underline">
          {t('account.title')}
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ShoppingBag}
            title={t('account.noOrders')}
            subtitle={t('account.noOrdersSub')}
            action={
              <Link to="/shop" className="btn-primary">
                {t('account.browseProducts')}
              </Link>
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const canCancel = !['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(order.status)
            const canReview = String(order.status || '').toLowerCase() !== 'cancelled'
            const canReturn = canRequestReturn(order)
            const daysLeft = order.status === 'Delivered' ? returnDaysLeft(order) : null
            return (
              <article key={order.id} className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-cream/70 px-4 py-2.5">
                  <div>
                    <p className="text-[13px] font-bold text-ink">
                      {t('account.orderId')}: #{order.id}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <StatusBadge status={order.status} label={t(`status.${order.status}`)} />
                </div>

                <ul className="divide-y divide-gray-100 px-4">
                  {(order.items || []).map((item, index) => (
                    <li key={`${item.id}-${item.size || ''}-${item.color || ''}-${index}`} className="flex items-center gap-3 py-2.5">
                      <SafeImage src={item.image} alt="" className="h-12 w-12 shrink-0 rounded object-contain" />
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
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[13px] font-bold text-ink">
                          {formatTaka(item.price * item.quantity)}
                        </span>
                        {canReview &&
                          (hasUserReviewed(item.id ?? item.productId, user.id) ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-ink-muted">
                              <Check size={11} />
                              {t('account.reviewed')}
                            </span>
                          ) : (
                            <Link
                              to={reviewLink(item)}
                              className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-brand hover:underline"
                            >
                              <Star size={11} />
                              {t('account.writeReview')}
                            </Link>
                          ))}
                      </div>
                    </li>
                  ))}
                </ul>

                <OrderReturns
                  order={order}
                  cancelingId={cancelingReturnId}
                  onCancel={(ret) => handleCancelReturn(order, ret)}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
                  <div className="text-[11px] text-ink-muted">
                    <p className="flex items-start gap-1.5">
                      <MapPin size={12} className="mt-0.5 shrink-0" />
                      {[
                        order.shippingAddress?.address,
                        order.shippingAddress?.upazila,
                        order.shippingAddress?.district,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                    <p className="mt-1">
                      {t('track.paymentMethod')}:{' '}
                      {order.paymentMethod === 'bkash'
                        ? t('checkout.bkash')
                        : order.paymentMethod === 'nagad'
                          ? t('checkout.nagad')
                          : t('checkout.cod')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-ink">
                      {t('cart.total')}: <span className="text-brand">{formatTaka(order.total)}</span>
                    </p>
                    {canReturn && (
                      <button
                        type="button"
                        onClick={() => setReturnOrder(order)}
                        className="inline-flex items-center gap-1 rounded border border-brand/30 bg-brand-light px-2.5 py-1.5 text-[11px] font-semibold text-brand-dark transition hover:bg-brand hover:text-white"
                      >
                        <RotateCcw size={13} />
                        {tx('Return / Exchange', 'রিটার্ন / এক্সচেঞ্জ')}
                      </button>
                    )}
                    {!canReturn && order.status === 'Delivered' && daysLeft !== null && daysLeft >= 0 && (
                      <span className="text-[10.5px] font-medium text-ink-muted">
                        {daysLeft === 0
                          ? tx('Last day for returns', 'রিটার্নের শেষ দিন')
                          : tx(`${daysLeft} days left for returns`, `রিটার্নের জন্য ${daysLeft} দিন বাকি`)}
                      </span>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => handleCancel(order.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 transition hover:bg-red-50"
                      >
                        <XCircle size={13} />
                        {tx('Cancel', 'বাতিল')}
                      </button>
                    )}
                    <Link to={`/track/${order.id}`} className="btn-dark px-3 py-1.5 text-[11px]">
                      {t('checkout.trackOrder')}
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {returnOrder && (
        <ReturnRequestModal
          order={returnOrder}
          onClose={() => setReturnOrder(null)}
          onSubmit={(payload) =>
            requestReturn(returnOrder.id, payload, {
              phone: returnOrder.shippingAddress?.phone || returnOrder.phone || '',
              order: returnOrder,
            })
          }
        />
      )}
    </div>
  )
}

export default MyOrders
