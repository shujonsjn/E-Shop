import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, RotateCcw, Repeat, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useLanguage } from '../i18n/LanguageContext'
import { formatTaka } from './ui'
import SafeImage from './SafeImage'
import { uploadReturnPhotos } from '../services/returns'
import {
  FAULT_REASONS,
  MAX_RETURN_PHOTOS,
  RETURN_REASONS,
  RETURN_WINDOW_DAYS,
  deliveryChargeAlreadyRefunded,
  isWithinReturnWindow,
  reasonLabel,
  remainingReturnQty,
} from '../utils/returns'
import { variantLabel } from '../utils/variants'

// Customer-facing modal for starting a return or exchange from My Orders or
// the Track page. Photos are compressed/uploaded first; the parent's onSubmit
// receives the full payload (including photo URLs) and calls requestReturn.
const ReturnRequestModal = ({ order, onClose, onSubmit }) => {
  const { tx, isBn } = useLanguage()
  const isEn = !isBn
  const fileInputRef = useRef(null)
  const [type, setType] = useState('return')
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [exchangeNote, setExchangeNote] = useState('')
  const [selected, setSelected] = useState({})
  const [files, setFiles] = useState([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!order) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [order, submitting, onClose])

  if (!order) return null

  const items = order.items || []
  const rows = items
    .map((item, index) => ({ item, index, remaining: remainingReturnQty(order, index) }))
    .filter((row) => row.remaining > 0)

  const toggleItem = (index) => {
    setSelected((prev) => {
      const next = { ...prev }
      if (next[index]) {
        delete next[index]
      } else {
        const max = remainingReturnQty(order, index)
        if (max > 0) next[index] = 1
      }
      return next
    })
  }

  const setQty = (index, value) => {
    const max = remainingReturnQty(order, index)
    const qty = Math.max(1, Math.min(max, Math.floor(Number(value) || 1)))
    setSelected((prev) => ({ ...prev, [index]: qty }))
  }

  const chosen = rows
    .filter((row) => selected[row.index])
    .map((row) => ({
      index: row.index,
      quantity: Math.min(Number(selected[row.index]) || 1, row.remaining),
      price: Number(row.item.price) || 0,
    }))

  const itemsTotal = chosen.reduce((sum, entry) => sum + entry.price * entry.quantity, 0)
  const fault = FAULT_REASONS.includes(reason)
  const deliveryRefund =
    type === 'return' && fault && !deliveryChargeAlreadyRefunded(order)
      ? Number(order.deliveryCharge) || 0
      : 0
  const estimate = type === 'return' ? itemsTotal + deliveryRefund : 0
  const windowOpen = isWithinReturnWindow(order)

  const onPickFiles = (event) => {
    const picked = Array.from(event.target.files || [])
    if (picked.length === 0) return
    const merged = [...files, ...picked]
      .filter((file, idx, list) => list.findIndex((f) => f.name === file.name && f.size === file.size) === idx)
      .slice(0, MAX_RETURN_PHOTOS)
    if (picked.length + files.length > MAX_RETURN_PHOTOS) {
      toast.error(
        tx(`You can attach up to ${MAX_RETURN_PHOTOS} photos`, `সর্বোচ্চ ${MAX_RETURN_PHOTOS}টি ছবি দেওয়া যাবে`)
      )
    }
    setFiles(merged)
    if (event.target) event.target.value = ''
  }

  const removeFile = (idx) => setFiles((prev) => prev.filter((_, i) => i !== idx))

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return
    if (chosen.length === 0) {
      toast.error(tx('Select at least one item', 'অন্তত একটি পণ্য নির্বাচন করুন'))
      return
    }
    if (!reason) {
      toast.error(tx('Select a reason', 'একটি কারণ নির্বাচন করুন'))
      return
    }
    if (type === 'exchange' && !exchangeNote.trim()) {
      toast.error(tx('Write which item you want in exchange', 'এক্সচেঞ্জে কোন পণ্য চান সেটি লিখুন'))
      return
    }
    setSubmitting(true)
    try {
      const photos = files.length > 0 ? await uploadReturnPhotos(files) : []
      const payload = {
        type,
        reason,
        note: note.trim(),
        exchangeNote: type === 'exchange' ? exchangeNote.trim() : '',
        photos,
        items: chosen.map(({ index, quantity }) => ({ index, quantity })),
      }
      const result = await onSubmit(payload)
      if (result?.ok !== false) onClose?.()
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-gray-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={tx('Return or exchange request', 'রিটার্ন / এক্সচেঞ্জ অনুরোধ')}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-ink">
              {tx('Return or exchange', 'রিটার্ন / এক্সচেঞ্জ')}
            </h2>
            <p className="mt-0.5 text-[11.5px] text-ink-muted">
              {tx(`Order #${order.id}`, `অর্ডার #${order.id}`)} ·{' '}
              {tx(`within ${RETURN_WINDOW_DAYS} days of delivery`, `ডেলিভারির ${RETURN_WINDOW_DAYS} দিনের মধ্যে`)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('Close', 'বন্ধ করুন')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
          >
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!windowOpen && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">
              {tx('The 7-day return window has passed for this order.', 'এই অর্ডারের ৭ দিনের রিটার্ন সময়সীমা পার হয়ে গেছে।')}
            </p>
          )}

          {/* Type */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">
              {tx('What do you want?', 'আপনি কী করতে চান?')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { key: 'return', label: tx('Return', 'রিটার্ন'), icon: RotateCcw },
                { key: 'exchange', label: tx('Exchange', 'এক্সচেঞ্জ'), icon: Repeat },
              ].map((option) => {
                const Icon = option.icon
                const active = type === option.key
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setType(option.key)}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-brand bg-brand-light text-brand-dark'
                        : 'border-gray-200 bg-white text-ink-muted hover:border-gray-300'
                    }`}
                  >
                    <Icon size={14} />
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Items */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">
              {tx('Select items', 'পণ্য নির্বাচন করুন')}
            </label>
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {rows.map(({ item, index, remaining }) => {
                const checked = Boolean(selected[index])
                const qty = Number(selected[index]) || 1
                return (
                  <li key={`${item.id}-${index}`} className="flex items-center gap-2.5 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(index)}
                      aria-label={tx(`Select ${item.name}`, `${item.name} নির্বাচন করুন`)}
                      className="h-4 w-4 shrink-0 accent-brand"
                    />
                    <SafeImage
                      src={item.image}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-[12px] font-semibold text-ink">
                        {tx(item.name, item.name_bn || item.name)}
                      </p>
                      <p className="text-[10.5px] text-ink-muted">
                        {variantLabel(item, isBn) ? `${variantLabel(item, isBn)} · ` : ''}
                        {formatTaka(item.price)} × {remaining}
                      </p>
                    </div>
                    {checked && remaining > 1 && (
                      <input
                        type="number"
                        min={1}
                        max={remaining}
                        value={qty}
                        onChange={(event) => setQty(index, event.target.value)}
                        aria-label={tx('Quantity', 'পরিমাণ')}
                        className="w-14 rounded-md border border-gray-300 px-2 py-1 text-center text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                      />
                    )}
                    {checked && remaining === 1 && (
                      <span className="text-[11px] font-semibold text-ink-muted">× 1</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>

          {/* Reason */}
          <div>
            <label htmlFor="return-reason" className="mb-1.5 block text-xs font-semibold text-ink">
              {tx('Reason', 'কারণ')}
            </label>
            <select
              id="return-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              <option value="">{tx('Select a reason', 'কারণ নির্বাচন করুন')}</option>
              {RETURN_REASONS.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {reasonLabel(entry.key, isEn)}
                </option>
              ))}
            </select>
          </div>

          {type === 'exchange' && (
            <div>
              <label htmlFor="return-exchange" className="mb-1.5 block text-xs font-semibold text-ink">
                {tx('Which item / size / colour do you want instead?', 'এর বদলে কোন পণ্য / সাইজ / রঙ চান?')}
              </label>
              <textarea
                id="return-exchange"
                value={exchangeNote}
                onChange={(event) => setExchangeNote(event.target.value)}
                rows={2}
                maxLength={500}
                placeholder={tx('e.g. same product in size L', 'যেমন: একই পণ্য L সাইজ')}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </div>
          )}

          <div>
            <label htmlFor="return-note" className="mb-1.5 block text-xs font-semibold text-ink">
              {tx('Note (optional)', 'নোট (ঐচ্ছিক)')}
            </label>
            <textarea
              id="return-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              maxLength={1000}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          {/* Photos */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">
              {tx('Photos (optional, up to 3)', 'ছবি (ঐচ্ছিক, সর্বোচ্চ ৩টি)')}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={onPickFiles}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={files.length >= MAX_RETURN_PHOTOS}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-[11.5px] font-semibold text-ink-muted transition hover:border-brand hover:text-brand disabled:opacity-50"
              >
                <Camera size={14} />
                {tx('Add photos', 'ছবি যোগ করুন')}
              </button>
              {files.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex max-w-[160px] items-center gap-1 rounded-full bg-cream px-2.5 py-1 text-[10.5px] text-ink"
                >
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    aria-label={tx('Remove photo', 'ছবি মুছুন')}
                    className="text-ink-muted hover:text-red-600"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Estimate */}
          {type === 'return' && chosen.length > 0 && (
            <p className="rounded-lg bg-cream/80 px-3 py-2 text-[11.5px] text-ink-muted">
              {tx('Estimated refund:', 'আনুমানিক রিফান্ড:')}{' '}
              <span className="font-bold text-ink">{formatTaka(estimate)}</span>
              {fault
                ? deliveryRefund > 0
                  ? tx(' (including delivery charge)', ' (ডেলিভারি চার্জসহ)')
                  : ''
                : tx(' (delivery charge not included)', ' (ডেলিভারি চার্জ ছাড়া)')}
              <span className="block text-[10.5px]">
                {tx(
                  'Final refund is confirmed after the product passes inspection.',
                  'পণ্য যাচাইয়ের পর চূড়ান্ত রিফান্ড নিশ্চিত করা হবে।'
                )}
              </span>
            </p>
          )}
          {type === 'exchange' && (
            <p className="rounded-lg bg-cream/80 px-3 py-2 text-[11.5px] text-ink-muted">
              {tx(
                'We will contact you to confirm the replacement and any price difference.',
                'বিকল্প পণ্য ও দামের পার্থক্য নিশ্চিত করতে আমরা যোগাযোগ করব।'
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-100 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-gray-300 px-3.5 py-2 text-xs font-semibold text-ink-muted transition hover:bg-gray-50 disabled:opacity-50"
          >
            {tx('Cancel', 'বাতিল')}
          </button>
          <button
            type="submit"
            disabled={submitting || chosen.length === 0 || !reason || !windowOpen}
            className="btn-primary px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? tx('Submitting…', 'পাঠানো হচ্ছে…')
              : type === 'exchange'
                ? tx('Submit exchange request', 'এক্সচেঞ্জ অনুরোধ পাঠান')
                : tx('Submit return request', 'রিটার্ন অনুরোধ পাঠান')}
          </button>
        </div>
      </form>
    </div>,
    document.body
  )
}

export default ReturnRequestModal
