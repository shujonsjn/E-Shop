import { CalendarDays } from 'lucide-react'
import { useAdminLang } from '../../admin/i18n/AdminLanguage'
import {
  DATE_PRESET_LABELS,
  createDateRange,
  dateRangeSpanLabel,
  resolveDateRange,
  todayKey,
} from '../../utils/dateRange'

const selectClass =
  'cursor-pointer rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 shadow-sm transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20'

const dateInputClass =
  'rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900 shadow-sm transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20'

const brandSelectClass =
  'cursor-pointer rounded-xl border border-[#EADFD2] bg-white py-2 pl-9 pr-8 text-[13px] font-medium text-[#222831] shadow-[0_1px_2px_rgba(34,40,49,0.04)] transition hover:border-[#F48721]/60 focus:border-[#C0560A] focus:outline-none focus:ring-2 focus:ring-[#C0560A]/15'

const brandDateInputClass =
  'rounded-xl border border-[#EADFD2] bg-white px-2.5 py-2 text-[13px] font-medium text-[#222831] shadow-[0_1px_2px_rgba(34,40,49,0.04)] transition hover:border-[#F48721]/60 focus:border-[#C0560A] focus:outline-none focus:ring-2 focus:ring-[#C0560A]/15'

/**
 * Date filter shared by every report summary. Presets (Today, Yesterday, 7 days,
 * 30 days, This month, All time) are shown alongside a custom from/to picker;
 * the default is always Today. Pass `brand` when it sits on the Kinile-branded
 * dashboard card surface.
 */
const AdminDateFilter = ({ value, onChange, className = '', brand = false }) => {
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)

  const range = value || createDateRange('today')
  const preset = range.preset || 'today'
  const today = todayKey()
  const spanLabel = dateRangeSpanLabel(range, isEn)

  const handlePresetChange = (event) => {
    const next = event.target.value
    if (next === 'custom') {
      const bounds = resolveDateRange(range)
      onChange({
        preset: 'custom',
        from: bounds.from || today,
        to: bounds.to || today,
      })
      return
    }
    onChange(createDateRange(next))
  }

  const updateCustom = (key, nextValue) => {
    const next = { preset: 'custom', from: range.from || today, to: range.to || today }
    next[key] = nextValue
    if (key === 'from' && next.to && nextValue > next.to) next.to = nextValue
    if (key === 'to' && next.from && nextValue < next.from) next.from = nextValue
    onChange(next)
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${className}`}
      role="group"
      aria-label={tx('তারিখ ফিল্টার', 'Date filter')}
    >
      <div className="relative inline-flex items-center">
        <CalendarDays
          size={15}
          className={`pointer-events-none absolute left-3 ${
            brand ? 'text-[#C0560A]' : 'text-gray-400'
          }`}
        />
        <select
          value={preset}
          onChange={handlePresetChange}
          aria-label={tx('তারিখ ফিল্টার', 'Date filter')}
          className={brand ? brandSelectClass : selectClass}
        >
          {DATE_PRESET_LABELS.map((item) => (
            <option key={item.key} value={item.key}>
              {isEn ? item.en : item.bn}
            </option>
          ))}
        </select>
      </div>

      {preset === 'custom' && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={range.from || today}
            max={range.to || today}
            onChange={(event) => updateCustom('from', event.target.value)}
            aria-label={tx('শুরুর তারিখ', 'Start date')}
            className={brand ? brandDateInputClass : dateInputClass}
          />
          <span aria-hidden="true" className={brand ? 'text-xs text-[#9A8C80]' : 'text-xs text-gray-400'}>
            –
          </span>
          <input
            type="date"
            value={range.to || today}
            min={range.from || undefined}
            max={today}
            onChange={(event) => updateCustom('to', event.target.value)}
            aria-label={tx('শেষ তারিখ', 'End date')}
            className={brand ? brandDateInputClass : dateInputClass}
          />
        </div>
      )}

      <span
        className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
          brand
            ? 'border border-[#F3DFCB] bg-[#FFF4E8] text-[#A24B0C]'
            : 'bg-gray-100 text-gray-600'
        }`}
        data-no-i18n
      >
        {spanLabel}
      </span>
    </div>
  )
}

export default AdminDateFilter
