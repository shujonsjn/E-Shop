import { Clock, RotateCcw, XCircle } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'
import { formatTaka } from './ui'
import SafeImage from './SafeImage'
import {
  RETURN_STATUS_STYLES,
  reasonLabel,
  returnsOf,
  statusLabel,
  typeLabel,
} from '../utils/returns'

const methodLabel = (method) => {
  const key = String(method || '').toLowerCase()
  if (key === 'bkash') return 'bKash'
  if (key === 'nagad') return 'Nagad'
  if (key === 'rocket') return 'Rocket'
  if (key === 'cash') return 'Cash'
  return method || ''
}

// Compact list of return / exchange requests shown under an order on My Orders
// and the Track page. Purely presentational; cancelling is handled by the page.
const OrderReturns = ({ order, onCancel, cancelingId = '' }) => {
  const { tx, isBn } = useLanguage()
  const isEn = !isBn
  const returns = returnsOf(order)
  if (returns.length === 0) return null

  return (
    <div className="space-y-2 border-t border-gray-100 px-4 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
        <RotateCcw size={12} />
        {tx('Return / Exchange', 'রিটার্ন / এক্সচেঞ্জ')}
      </p>
      {returns.map((ret) => {
        const status = ret.status || 'Requested'
        const refund = ret.refund || null
        const exchange = ret.exchange || null
        return (
          <div
            key={ret.id}
            className="rounded-lg border border-gray-200 bg-cream/40 px-3 py-2.5 text-[11.5px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold text-ink ring-1 ring-gray-200">
                  {typeLabel(ret.type, isEn)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1 ${
                    RETURN_STATUS_STYLES[status] || 'bg-gray-100 text-gray-600 ring-gray-200'
                  }`}
                >
                  {statusLabel(status, isEn)}
                </span>
                {ret.requestedAt && (
                  <span className="text-[10px] text-ink-muted">
                    {new Date(ret.requestedAt).toLocaleString()}
                  </span>
                )}
              </div>
              {status === 'Requested' && onCancel && (
                <button
                  type="button"
                  onClick={() => onCancel(ret)}
                  disabled={cancelingId === String(ret.id)}
                  className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[10.5px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                >
                  <XCircle size={11} />
                  {cancelingId === String(ret.id)
                    ? tx('Cancelling…', 'বাতিল হচ্ছে…')
                    : tx('Cancel request', 'অনুরোধ বাতিল')}
                </button>
              )}
            </div>

            <ul className="mt-2 space-y-1">
              {(ret.items || []).map((item, idx) => (
                <li key={`${item.index}-${idx}`} className="flex items-center gap-2">
                  <SafeImage
                    src={order.items?.[item.index]?.image || item.image}
                    alt=""
                    className="h-8 w-8 shrink-0 rounded object-contain"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">
                    {tx(item.name, item.name_bn || item.name)}
                  </span>
                  <span className="shrink-0 text-ink-muted">
                    × {item.quantity} · {formatTaka((Number(item.price) || 0) * (Number(item.quantity) || 0))}
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-1.5 text-ink-muted">
              <span className="font-semibold text-ink">{tx('Reason:', 'কারণ:')}</span>{' '}
              {reasonLabel(ret.reason, isEn)}
              {ret.note ? ` — ${ret.note}` : ''}
            </p>
            {ret.type === 'exchange' && ret.exchangeNote && (
              <p className="mt-0.5 text-ink-muted">
                <span className="font-semibold text-ink">{tx('Wants:', 'চেয়েছেন:')}</span>{' '}
                {ret.exchangeNote}
              </p>
            )}

            {Array.isArray(ret.photos) && ret.photos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ret.photos.map((photo, idx) => (
                  <a
                    key={`${ret.id}-photo-${idx}`}
                    href={photo}
                    target="_blank"
                    rel="noreferrer"
                    className="block h-12 w-12 overflow-hidden rounded border border-gray-200 bg-white"
                  >
                    <img src={photo} alt="" className="h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            )}

            {ret.type === 'return' && refund && Number(refund.amount) >= 0 && status === 'Completed' && (
              <p className="mt-1.5 rounded bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800">
                {tx('Refunded', 'রিফান্ড দেওয়া হয়েছে')}: {formatTaka(refund.amount)}
                {refund.method ? ` · ${methodLabel(refund.method)}` : ''}
                {refund.transactionId ? ` · ${refund.transactionId}` : ''}
              </p>
            )}

            {ret.type === 'exchange' && exchange && status === 'Completed' && (
              <p className="mt-1.5 rounded bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800">
                {tx('Exchange completed', 'এক্সচেঞ্জ সম্পন্ন')}
                {Number(exchange.customerPays) > 0
                  ? ` · ${tx('paid', 'দিয়েছেন')} ${formatTaka(exchange.customerPays)}`
                  : ''}
                {Number(exchange.weRefund) > 0
                  ? ` · ${tx('refunded', 'ফেরত')} ${formatTaka(exchange.weRefund)}`
                  : ''}
              </p>
            )}

            {Array.isArray(ret.history) && ret.history.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 border-t border-gray-200/70 pt-1.5">
                {ret.history.map((entry, idx) => (
                  <li key={idx} className="flex items-start gap-1 text-[10.5px] text-ink-muted">
                    <Clock size={10} className="mt-0.5 shrink-0" />
                    <span>
                      <span className="font-semibold text-ink">{statusLabel(entry.status, isEn)}</span>
                      {entry.date ? ` · ${new Date(entry.date).toLocaleString()}` : ''}
                      {entry.note ? ` — ${entry.note}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default OrderReturns
