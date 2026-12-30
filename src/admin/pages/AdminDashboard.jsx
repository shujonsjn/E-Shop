import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Clock3,
  ListChecks,
  Minus,
  Package,
  PackageCheck,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProducts } from '../../context/ProductsContext'
import { useSettings } from '../../context/SettingsContext'
import { useAdminLang } from '../i18n/AdminLanguage'
import { ORDER_STATUSES, ORDER_STATUS_LABELS, formatTaka } from '../constants/orderStatus'
import AdminDateFilter from '../../components/admin/AdminDateFilter'
import {
  createDateRange,
  dateKeyOf,
  inDateRange,
  localDateKey,
  resolveDateRange,
  todayKey,
} from '../../utils/dateRange'
import { completedRefundTotal, flattenReturns, orderNetTotal } from '../../utils/returns'

const DAY_MS = 24 * 60 * 60 * 1000

const EN_STATUS_LABELS = {
  Pending: 'Pending',
  Confirmed: 'Confirmed',
  Packed: 'Packed',
  Shipped: 'Shipped',
  'Out for Delivery': 'Out for Delivery',
  Delivered: 'Delivered',
  Cancelled: 'Cancelled',
}

// Colours for status chips, dots and the progress bars in the order-status card.
// Full class names stay literal so Tailwind picks them up when it scans this file.
const STATUS_META = {
  Pending: {
    text: 'text-amber-700',
    chip: 'bg-amber-50 ring-amber-200',
    barFrom: '#F59E0B',
    barTo: '#B45309',
    dot: '#D97706',
  },
  Confirmed: {
    text: 'text-sky-700',
    chip: 'bg-sky-50 ring-sky-200',
    barFrom: '#38BDF8',
    barTo: '#0369A1',
    dot: '#0284C7',
  },
  Packed: {
    text: 'text-violet-700',
    chip: 'bg-violet-50 ring-violet-200',
    barFrom: '#A78BFA',
    barTo: '#6D28D9',
    dot: '#7C3AED',
  },
  Shipped: {
    text: 'text-indigo-700',
    chip: 'bg-indigo-50 ring-indigo-200',
    barFrom: '#818CF8',
    barTo: '#4338CA',
    dot: '#4F46E5',
  },
  'Out for Delivery': {
    text: 'text-orange-700',
    chip: 'bg-orange-50 ring-orange-200',
    barFrom: '#FB923C',
    barTo: '#C2410C',
    dot: '#EA580C',
  },
  Delivered: {
    text: 'text-emerald-700',
    chip: 'bg-emerald-50 ring-emerald-200',
    barFrom: '#10B981',
    barTo: '#047857',
    dot: '#059669',
  },
  Cancelled: {
    text: 'text-rose-700',
    chip: 'bg-rose-50 ring-rose-200',
    barFrom: '#FB7185',
    barTo: '#BE123C',
    dot: '#E11D48',
  },
}

// KPI icons stay inside Kinile's orange / warm-gold / cream family so the
// dashboard reads as part of the storefront rather than a separate template.
const KPI_TONES = {
  amber:
    'bg-[#FFF3E6] text-[#C0560A] ring-[#F8DCC2] shadow-[0_10px_20px_-14px_rgba(192,86,10,0.4)]',
  copper:
    'bg-[#FFECE5] text-[#C2410C] ring-[#FBD5C5] shadow-[0_10px_20px_-14px_rgba(194,65,12,0.35)]',
  gold: 'bg-[#FFF6DC] text-[#A16207] ring-[#F7E3AC] shadow-[0_10px_20px_-14px_rgba(161,98,7,0.3)]',
  cream:
    'bg-[#F5EFE8] text-[#57534E] ring-[#E8DDD1] shadow-[0_10px_20px_-14px_rgba(87,83,78,0.25)]',
}

const BADGE_TONES = {
  good: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warn: 'bg-rose-50 text-rose-700 ring-rose-200',
  neutral: 'bg-[#F7F2EC] text-[#6B6259] ring-[#E9DFD4]',
}

// Counts a dashboard figure smoothly from its previous value to the next one.
// Supports one decimal for percentages; reduced-motion users see the final
// number immediately.
const AnimatedNumber = ({ value, prefix = '', suffix = '' }) => {
  const target = Number(value)
  const finite = Number.isFinite(target)
  const targetDecimals = finite && !Number.isInteger(target) ? 1 : 0
  const [shown, setShown] = useState(0)
  const shownRef = useRef(0)

  useEffect(() => {
    if (!finite) return undefined
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reduce) {
      shownRef.current = target
      setShown(target)
      return undefined
    }
    const from = shownRef.current
    let frame = 0
    const start = performance.now()
    const duration = 650
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = progress < 1 ? from + (target - from) * eased : target
      shownRef.current = next
      setShown(targetDecimals ? Number(next.toFixed(targetDecimals)) : Math.round(next))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, finite, targetDecimals])

  if (!finite) return <>{value}</>
  const text = Number(shown).toLocaleString('en-US', {
    minimumFractionDigits: targetDecimals,
    maximumFractionDigits: targetDecimals,
  })
  return <>{`${prefix}${text}${suffix}`}</>
}

const parseDateKey = (key) => {
  const [year, month, day] = String(key || '')
    .split('-')
    .map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}

// The equally long window immediately before the selected range, used for the
// "vs previous period" trend on the summary cards. "All time" has no previous
// window and returns null.
const previousDateRange = (range) => {
  const { from, to } = resolveDateRange(range)
  const fromDate = parseDateKey(from)
  const toDate = parseDateKey(to)
  if (!fromDate || !toDate) return null
  const days = Math.max(1, Math.round((toDate - fromDate) / DAY_MS) + 1)
  const prevTo = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - 1)
  const prevFrom = new Date(
    prevTo.getFullYear(),
    prevTo.getMonth(),
    prevTo.getDate() - (days - 1)
  )
  return { preset: 'custom', from: localDateKey(prevFrom), to: localDateKey(prevTo) }
}

const trendOf = (current, previous, hasPrevious) => {
  if (!hasPrevious) return null
  const now = Number(current) || 0
  const before = Number(previous) || 0
  if (before === 0) {
    return now === 0
      ? { direction: 'flat', text: '0%' }
      : { direction: 'up', text: '+100%' }
  }
  const change = ((now - before) / Math.abs(before)) * 100
  if (Math.abs(change) < 0.05) return { direction: 'flat', text: '0%' }
  const size = Math.abs(change)
  const formatted = size >= 100 ? size.toFixed(0) : size.toFixed(1)
  return { direction: change > 0 ? 'up' : 'down', text: `${change > 0 ? '+' : '-'}${formatted}%` }
}

const TrendPill = ({ trend }) => {
  if (!trend) return null
  const tone =
    trend.direction === 'up'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : trend.direction === 'down'
        ? 'bg-rose-50 text-rose-700 ring-rose-200'
        : 'bg-[#F7F2EC] text-[#6B6259] ring-[#E9DFD4]'
  const Icon = trend.direction === 'up' ? ArrowUpRight : trend.direction === 'down' ? ArrowDownRight : Minus
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none ring-1 ${tone}`}
    >
      <Icon size={11} />
      {trend.text}
    </span>
  )
}

const compactTaka = (value) => {
  const amount = Number(value) || 0
  if (amount >= 10000000) {
    const n = amount / 10000000
    return `৳${n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '')}Cr`
  }
  if (amount >= 100000) {
    const n = amount / 100000
    return `৳${n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '')}L`
  }
  if (amount >= 1000) {
    const n = amount / 1000
    return `৳${n.toFixed(n >= 10 ? 0 : 1).replace(/\.0$/, '')}k`
  }
  return `৳${Math.round(amount)}`
}

// Rounds the sales axis up to a clean step that divides nicely into 4 gridlines.
const niceCeil = (value, divisions = 4) => {
  if (!(value > 0)) return divisions * 100
  const rawStep = value / divisions
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const normalized = rawStep / magnitude
  const step =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) *
    magnitude
  return step * divisions
}

// Groups non-cancelled orders into 12 monthly, 30 daily or 7 daily buckets that
// end on the selected range's last day. Nothing is fabricated: quiet days stay
// at zero.
const buildPerformanceBuckets = (orders, period, endKey) => {
  const end = parseDateKey(endKey) || new Date()
  const buckets = []
  if (period === '7d' || period === '30d') {
    const days = period === '7d' ? 7 : 30
    for (let i = days - 1; i >= 0; i -= 1) {
      const date = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)
      const label = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
      buckets.push({
        key: localDateKey(date),
        label,
        fullLabel: date.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        sales: 0,
        orders: 0,
      })
    }
  } else {
    for (let i = 11; i >= 0; i -= 1) {
      const date = new Date(end.getFullYear(), end.getMonth() - i, 1)
      buckets.push({
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
        label: date.toLocaleDateString('en-GB', { month: 'short' }),
        fullLabel: date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
        sales: 0,
        orders: 0,
      })
    }
  }
  const indexByKey = new Map(buckets.map((bucket, index) => [bucket.key, index]))
  ;(Array.isArray(orders) ? orders : []).forEach((order) => {
    if (!order || order.status === 'Cancelled') return
    const key = dateKeyOf(order.createdAt || order.created_at)
    if (!key) return
    const bucketKey = period === '12m' ? key.slice(0, 7) : key
    const index = indexByKey.get(bucketKey)
    if (index == null) return
    buckets[index].sales += orderNetTotal(order)
    buckets[index].orders += 1
  })
  return buckets
}

const smoothPath = (points, top, bottom) => {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  const clampY = (y) => Math.min(bottom, Math.max(top, y))
  let path = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] || p2
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6)
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6)
    path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`
  }
  return path
}

const useElementWidth = () => {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return undefined
    const update = () => setWidth(Math.round(element.clientWidth))
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, width]
}

const PerformanceChart = ({ buckets, period, tx }) => {
  const [containerRef, width] = useElementWidth()
  const [hoverIndex, setHoverIndex] = useState(null)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')

  useEffect(() => {
    setHoverIndex(null)
  }, [buckets, period])

  const count = buckets.length
  const w = width || 640
  const compact = w < 500
  const height = compact ? 228 : 264
  const left = compact ? 44 : 54
  const right = compact ? 36 : 46
  const top = 16
  const bottom = 30
  const plotW = Math.max(40, w - left - right)
  const plotH = height - top - bottom
  const slot = plotW / count
  const maxSalesRaw = Math.max(0, ...buckets.map((bucket) => bucket.sales))
  const maxOrdersRaw = Math.max(0, ...buckets.map((bucket) => bucket.orders))
  const salesMax = niceCeil(maxSalesRaw)
  const orderMax = Math.max(4, Math.ceil(maxOrdersRaw / 4) * 4)
  const totalSales = buckets.reduce((sum, bucket) => sum + bucket.sales, 0)
  const totalOrders = buckets.reduce((sum, bucket) => sum + bucket.orders, 0)
  const empty = totalSales === 0 && totalOrders === 0
  const barWidth = Math.min(period === '12m' ? 26 : 22, Math.max(4, slot * (period === '30d' ? 0.5 : 0.42)))
  const plotBottom = top + plotH
  const gridValues = [0, 1, 2, 3, 4]
  const points = buckets.map((bucket, index) => ({
    x: left + slot * index + slot / 2,
    y: top + plotH - (bucket.orders / orderMax) * plotH,
  }))
  const linePath = totalOrders > 0 ? smoothPath(points, top, plotBottom) : ''
  const lineArea = linePath
    ? `${linePath} L ${points[points.length - 1].x} ${plotBottom} L ${points[0].x} ${plotBottom} Z`
    : ''

  const minGap = period === '12m' ? 34 : 46
  let labelStep = Math.max(1, Math.ceil(count / Math.max(1, Math.floor(plotW / minGap))))
  if (period === '12m') labelStep = Math.min(labelStep, 2)
  const labelStart = count > 0 ? (count - 1) % labelStep : 0

  const hovered = hoverIndex != null && hoverIndex >= 0 && hoverIndex < count ? buckets[hoverIndex] : null
  const hoveredX = hoverIndex != null ? left + slot * hoverIndex + slot / 2 : 0
  const tooltipLeft = Math.min(74, Math.max(26, (hoveredX / w) * 100))
  const firstLabel = buckets[0]?.fullLabel || ''
  const lastLabel = buckets[count - 1]?.fullLabel || ''
  const summaryLabel = tx(
    `${firstLabel} থেকে ${lastLabel} পর্যন্ত মোট বিক্রয় ${formatTaka(totalSales)} এবং ${totalOrders}টি অর্ডার। বাম ও ডান তীর চেপে প্রতিটি ঘর দেখুন।`,
    `From ${firstLabel} to ${lastLabel}: total sales ${formatTaka(totalSales)} and ${totalOrders} orders. Press the left and right arrow keys to explore each point.`
  )

  const handleKeyDown = (event) => {
    if (!count) return
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      setHoverIndex((current) => (current == null ? 0 : (current + 1) % count))
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setHoverIndex((current) => (current == null ? count - 1 : (current - 1 + count) % count))
    } else if (event.key === 'Escape') {
      setHoverIndex(null)
    }
  }

  if (!width) {
    return (
      <div
        ref={containerRef}
        className="mt-4 h-[228px] w-full animate-pulse rounded-xl bg-[#F7F1EA] sm:h-[264px]"
      />
    )
  }

  return (
    <div
      ref={containerRef}
      role="group"
      tabIndex={0}
      aria-label={summaryLabel}
      onKeyDown={handleKeyDown}
      onBlur={() => setHoverIndex(null)}
      className="dash-focus relative mt-4 rounded-xl outline-none"
    >
      <svg
        width={w}
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        className="block h-auto w-full overflow-visible"
        aria-hidden="true"
        onMouseLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id={`bar-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFB25B" />
            <stop offset="52%" stopColor="#F48721" />
            <stop offset="100%" stopColor="#C0560A" />
          </linearGradient>
          <linearGradient id={`lineArea-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18864B" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#18864B" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridValues.map((grid) => {
          const y = top + (plotH * grid) / 4
          return (
            <g key={grid}>
              <line
                x1={left}
                x2={w - right}
                y1={y}
                y2={y}
                stroke={grid === 4 ? '#E3D7C9' : '#F0E8DF'}
                strokeDasharray={grid === 4 ? undefined : '3 6'}
              />
              <text
                x={left - 9}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="#7D7064"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {compactTaka((salesMax * (4 - grid)) / 4)}
              </text>
              <text
                x={w - right + 9}
                y={y + 3.5}
                textAnchor="start"
                fontSize="10"
                fill="#157347"
                opacity="0.9"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {Math.round((orderMax * (4 - grid)) / 4)}
              </text>
            </g>
          )
        })}

        {hovered && (
          <line
            x1={hoveredX}
            x2={hoveredX}
            y1={top}
            y2={plotBottom}
            stroke="#D8CCBE"
            strokeDasharray="3 4"
          />
        )}

        {buckets.map((bucket, index) => {
          if (!(bucket.sales > 0)) return null
          const barHeight = (bucket.sales / salesMax) * plotH
          const x = left + slot * index + (slot - barWidth) / 2
          const y = top + plotH - barHeight
          const dimmed = hoverIndex != null && hoverIndex !== index
          return (
            <rect
              key={bucket.key}
              className="dash-bar"
              x={x}
              y={y}
              width={barWidth}
              height={Math.max(barHeight, 2)}
              rx={Math.min(7, barWidth / 2)}
              fill={`url(#bar-${uid})`}
              style={{
                animationDelay: `${index * 32}ms`,
                opacity: dimmed ? 0.4 : 1,
              }}
            />
          )
        })}

        {totalOrders > 0 && (
          <>
            <path d={lineArea} fill={`url(#lineArea-${uid})`} />
            <path
              d={linePath}
              fill="none"
              stroke="#18864B"
              strokeWidth="7"
              strokeLinecap="round"
              opacity="0.1"
            />
            <path
              d={linePath}
              fill="none"
              stroke="#18864B"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength="1"
              className="dash-line"
            />
            {points.map((point, index) => {
              const active = hoverIndex === index
              return (
                <circle
                  key={buckets[index].key}
                  cx={point.x}
                  cy={point.y}
                  r={active ? 4.6 : 2.7}
                  fill="#FFFFFF"
                  stroke="#18864B"
                  strokeWidth={active ? 2.6 : 2}
                  style={{ transition: 'r 0.15s ease' }}
                />
              )
            })}
          </>
        )}

        <g>
          {buckets.map((bucket, index) => {
            if ((index - labelStart) % labelStep !== 0) return null
            return (
              <text
                key={bucket.key}
                x={left + slot * index + slot / 2}
                y={height - 8}
                textAnchor="middle"
                fontSize="10.5"
                fill="#7D7064"
              >
                {bucket.label}
              </text>
            )
          })}
        </g>

        {buckets.map((bucket, index) => (
          <rect
            key={`hit-${bucket.key}`}
            x={left + slot * index}
            y={top}
            width={slot}
            height={plotH}
            fill="transparent"
            onPointerEnter={() => setHoverIndex(index)}
            onPointerDown={() => setHoverIndex(index)}
          />
        ))}
      </svg>

      {empty && !hovered && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-2xl border border-[#EFE3D5] bg-white/95 px-4 py-3 text-center shadow-[0_18px_36px_-20px_rgba(34,40,49,0.28)] backdrop-blur-sm">
            <p className="text-[12.5px] font-semibold text-[#222831]">
              {tx('এই সময়ে কোনো অর্ডার নেই', 'No orders in this period')}
            </p>
            <p className="mt-0.5 text-[11px] text-[#7A7067]">
              {tx('নতুন অর্ডার এলে চার্টে দেখা যাবে', 'New orders will appear here')}
            </p>
          </div>
        </div>
      )}

      {hovered && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute top-1 z-10 min-w-[148px] -translate-x-1/2 rounded-xl border border-[#EFE3D5] bg-white/98 px-3 py-2.5 shadow-[0_18px_38px_-18px_rgba(34,40,49,0.3)] backdrop-blur-md"
          style={{ left: `${tooltipLeft}%` }}
        >
          <p className="text-[10.5px] font-semibold text-[#222831]">{hovered.fullLabel}</p>
          <p className="mt-1.5 flex items-center justify-between gap-4 text-[11px] text-[#6B6259]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F48721]" />
              {tx('বিক্রয়', 'Sales')}
            </span>
            <span className="font-semibold tabular-nums text-[#222831]" data-no-i18n>
              {formatTaka(hovered.sales)}
            </span>
          </p>
          <p className="mt-0.5 flex items-center justify-between gap-4 text-[11px] text-[#6B6259]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#18864B]" />
              {tx('অর্ডার', 'Orders')}
            </span>
            <span className="font-semibold tabular-nums text-[#222831]" data-no-i18n>
              {hovered.orders.toLocaleString('en-US')}
            </span>
          </p>
        </div>
      )}
    </div>
  )
}

const DeliveryGauge = ({ percent, label }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const ticks = 34
  const startAngle = 135
  const sweep = 270
  const clamped = Math.min(100, Math.max(0, Number(percent) || 0))
  const active = Math.round((clamped / 100) * ticks)

  return (
    <div className="relative mx-auto h-[186px] w-[228px] max-w-full">
      <svg viewBox="0 0 228 186" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id={`gauge-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFB25B" />
            <stop offset="55%" stopColor="#F48721" />
            <stop offset="100%" stopColor="#C0560A" />
          </linearGradient>
        </defs>
        {Array.from({ length: ticks }, (_, index) => {
          const angle = ((startAngle + (index * sweep) / (ticks - 1)) * Math.PI) / 180
          const isActive = index < active
          const r1 = 68
          const r2 = 86
          return (
            <line
              key={index}
              x1={114 + Math.cos(angle) * r1}
              y1={96 + Math.sin(angle) * r1}
              x2={114 + Math.cos(angle) * r2}
              y2={96 + Math.sin(angle) * r2}
              stroke={isActive ? `url(#gauge-${uid})` : '#EFE5DA'}
              strokeWidth={isActive ? 7.2 : 6.4}
              strokeLinecap="round"
              className={isActive ? 'dash-gauge-tick' : undefined}
              style={isActive ? { animationDelay: `${index * 16}ms` } : undefined}
            />
          )
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-2">
        <p className="text-[36px] font-extrabold leading-none tracking-tight text-[#222831] tabular-nums">
          <AnimatedNumber value={clamped} suffix="%" />
        </p>
        <p className="mt-2 text-[10.5px] font-medium text-[#7A7067]">{label}</p>
      </div>
    </div>
  )
}

const KpiCard = ({ icon: Icon, tone = 'amber', title, value, trend, badge, hint, linkTo, linkLabel, compareLabel }) => (
  <div className="glass-card dash-lift dash-kpi group relative flex flex-col p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11.5px] font-medium text-[#7A7067] sm:text-xs">{title}</p>
        <p className="mt-2.5 break-words text-[21px] font-extrabold leading-none tracking-tight text-[#222831] tabular-nums sm:text-[25px] xl:text-[26px]">
          {value}
        </p>
      </div>
      <span
        className={`dash-kpi-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ring-1 sm:h-11 sm:w-11 ${
          KPI_TONES[tone] || KPI_TONES.amber
        }`}
      >
        <Icon size={19} />
      </span>
    </div>

    <div className="mt-3.5 flex min-h-[22px] flex-wrap items-center gap-x-2 gap-y-1">
      {trend ? (
        <>
          <TrendPill trend={trend} />
          {compareLabel ? (
            <span className="text-[10.5px] text-[#9A8C80]">{compareLabel}</span>
          ) : null}
        </>
      ) : badge ? (
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none ring-1 ${
            BADGE_TONES[badge.tone] || BADGE_TONES.neutral
          }`}
        >
          {badge.text}
        </span>
      ) : null}
    </div>

    {hint ? <p className="mt-1.5 truncate text-[11px] text-[#7A7067]">{hint}</p> : null}

    <span className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#C0560A] transition-all duration-200 group-hover:gap-2 group-hover:text-[#9E4508]">
      {linkLabel}
      <ArrowRight size={12} />
    </span>

    <Link
      to={linkTo}
      aria-label={`${title} — ${linkLabel}`}
      className="absolute inset-0 rounded-[1.25rem] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FBF9F5]"
    />
  </div>
)

const formatOrderDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const AdminDashboard = () => {
  const { orders } = useAuth()
  const { products } = useProducts()
  const { settings } = useSettings()
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)
  const [dateRange, setDateRange] = useState(() => createDateRange('today'))
  const [chartPeriod, setChartPeriod] = useState('12m')
  const isToday = dateRange.preset === 'today'

  const allOrders = Array.isArray(orders) ? orders : []
  const allProducts = Array.isArray(products) ? products : []

  // Selected-period report (defaults to Today).
  const rangeOrders = allOrders.filter((order) =>
    inDateRange(order?.createdAt || order?.created_at, dateRange)
  )
  const reportPaidOrders = rangeOrders.filter((order) => order?.status !== 'Cancelled')
  // Net sales subtract completed return/exchange refunds.
  const reportRefunded = rangeOrders.reduce((sum, order) => sum + completedRefundTotal(order), 0)
  const reportReturnCount = flattenReturns(rangeOrders).length
  const reportSales = reportPaidOrders.reduce((sum, order) => sum + orderNetTotal(order), 0)
  const expenses = Array.isArray(settings?.expenses) ? settings.expenses : []
  const reportExpenseRows = expenses.filter((expense) =>
    inDateRange(expense?.date || expense?.createdAt, dateRange)
  )
  const reportExpenses = reportExpenseRows.reduce(
    (sum, expense) => sum + (Number(expense.amount) || 0),
    0
  )
  const reportProfit = reportSales - reportExpenses
  const reportDelivered = rangeOrders.filter((order) => order?.status === 'Delivered').length
  const reportPending = rangeOrders.filter((order) => order?.status === 'Pending').length
  const customerKeyOf = (order) =>
    String(
      order?.shippingAddress?.phone ||
        order?.phone ||
        order?.userEmail ||
        order?.userId ||
        ''
    )
  const reportCustomers = new Set(reportPaidOrders.map(customerKeyOf).filter(Boolean)).size

  // Previous equally long window, for the trend badges on the summary cards.
  const prevRange = previousDateRange(dateRange)
  const prevOrders = prevRange
    ? allOrders.filter((order) => inDateRange(order?.createdAt || order?.created_at, prevRange))
    : []
  const prevPaidOrders = prevOrders.filter((order) => order?.status !== 'Cancelled')
  const prevSales = prevPaidOrders.reduce((sum, order) => sum + orderNetTotal(order), 0)
  const prevCustomers = new Set(prevPaidOrders.map(customerKeyOf).filter(Boolean)).size
  const hasPrevious = Boolean(prevRange)
  const salesTrend = trendOf(reportSales, prevSales, hasPrevious)
  const ordersTrend = trendOf(rangeOrders.length, prevOrders.length, hasPrevious)
  const customersTrend = trendOf(reportCustomers, prevCustomers, hasPrevious)
  const allTimeBadge = { text: tx('সব সময়', 'All time'), tone: 'neutral' }

  const outOfStock = allProducts.filter((product) => {
    if (product?.stock == null) return false
    const stock = Number(product.stock)
    return Number.isFinite(stock) && stock <= 0
  }).length
  const productBadge =
    allProducts.length === 0
      ? { text: tx('কোনো পণ্য নেই', 'No products'), tone: 'neutral' }
      : outOfStock > 0
        ? { text: tx(`${outOfStock}টি স্টক আউট`, `${outOfStock} out of stock`), tone: 'warn' }
        : { text: tx('স্টকে আছে', 'In stock'), tone: 'good' }

  // Performance chart: trailing 12 months / 30 days / 7 days ending at the
  // selected period's last day.
  const bounds = resolveDateRange(dateRange)
  const chartEndKey = bounds.to || todayKey()
  const performanceBuckets = useMemo(
    () => buildPerformanceBuckets(allOrders, chartPeriod, chartEndKey),
    [allOrders, chartPeriod, chartEndKey]
  )

  // Order success gauge: delivered vs cancelled in the selected period.
  const reportCancelled = rangeOrders.filter((order) => order?.status === 'Cancelled').length
  const closedOrders = reportDelivered + reportCancelled
  const successRate = closedOrders > 0 ? (reportDelivered / closedOrders) * 100 : 0

  // This week / last week / the week before, ending today.
  const nowDate = new Date()
  const windowKey = (offsetDays) =>
    localDateKey(new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + offsetDays))
  const weekCount = (shiftDays) => {
    const fromKey = windowKey(shiftDays - 6)
    const toKey = windowKey(shiftDays)
    return allOrders.filter((order) => {
      const key = dateKeyOf(order?.createdAt || order?.created_at)
      return Boolean(key) && key >= fromKey && key <= toKey
    }).length
  }
  const thisWeekCount = weekCount(0)
  const lastWeekCount = weekCount(-7)
  const prevWeekCount = weekCount(-14)
  const thisWeekTrend = trendOf(thisWeekCount, lastWeekCount, true)
  const lastWeekTrend = trendOf(lastWeekCount, prevWeekCount, true)

  // Recent orders and status distribution (all time).
  const recentOrders = [...allOrders]
    .sort(
      (a, b) =>
        (new Date(b.createdAt || b.created_at || 0).getTime() || 0) -
        (new Date(a.createdAt || a.created_at || 0).getTime() || 0)
    )
    .slice(0, 6)
  const statusCounts = ORDER_STATUSES.reduce((counts, status) => {
    counts[status] = allOrders.filter((order) => order?.status === status).length
    return counts
  }, {})
  const totalAllOrders = allOrders.length

  const salesHint = [
    `${reportPaidOrders.length} ${tx('টি বৈধ অর্ডার', 'valid orders')}`,
    reportReturnCount > 0 ? `${reportReturnCount} ${tx('টি রিটার্ন', 'returns')}` : '',
    reportRefunded > 0 ? `${tx('রিফান্ড', 'refunded')} ${formatTaka(reportRefunded)}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  const summaryItems = [
    {
      icon: ShoppingBag,
      tile: 'bg-[#FFF1E3] text-[#C0560A] ring-[#F8DCC2]',
      label: isToday ? tx('আজকের অর্ডার', "Today's Orders") : tx('অর্ডার', 'Orders'),
      value: <AnimatedNumber value={rangeOrders.length} />,
      hint: `${reportDelivered} ${tx('ডেলিভারি সম্পন্ন', 'Delivered')} · ${reportPending} ${tx('অপেক্ষমাণ', 'Pending')}`,
    },
    {
      icon: Wallet,
      tile: 'bg-[#FFF5DC] text-[#A16207] ring-[#F5E0A8]',
      label: isToday ? tx('আজকের বিক্রয়', "Today's Sales") : tx('বিক্রয়', 'Sales'),
      value: <AnimatedNumber value={reportSales} prefix="৳" />,
      hint: salesHint,
    },
    {
      icon: Receipt,
      tile: 'bg-[#F5EFE8] text-[#57534E] ring-[#E8DDD1]',
      label: isToday ? tx('আজকের খরচ', "Today's Expenses") : tx('খরচ', 'Expenses'),
      value: <AnimatedNumber value={reportExpenses} prefix="৳" />,
      hint: `${reportExpenseRows.length} ${tx('টি রেকর্ড', 'records')}`,
    },
    {
      icon: TrendingUp,
      tile:
        reportProfit >= 0
          ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
          : 'bg-rose-50 text-rose-700 ring-rose-200',
      label: isToday ? tx('আজকের মুনাফা', "Today's Profit") : tx('মুনাফা', 'Profit'),
      value: <AnimatedNumber value={reportProfit} prefix="৳" />,
      hint: tx('আয় − খরচ', 'Revenue − expenses'),
    },
  ]

  const chartPeriodOptions = [
    { key: '12m', label: tx('গত ১২ মাস', 'Last 12 months') },
    { key: '30d', label: tx('গত ৩০ দিন', 'Last 30 days') },
    { key: '7d', label: tx('শেষ ৭ দিন', 'Last 7 days') },
  ]

  return (
    <div className="mx-auto max-w-[1500px]">
      {/* Shared date filter */}
      <div className="mb-4 flex items-center justify-end">
        <AdminDateFilter value={dateRange} onChange={setDateRange} brand />
      </div>

      {/* Reference-style KPI row */}
      <div className="admin-stagger mb-5 grid grid-cols-1 gap-4 min-[430px]:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Wallet}
          tone="amber"
          title={tx('মোট বিক্রয়', 'Total Sales')}
          value={<AnimatedNumber value={reportSales} prefix="৳" />}
          trend={salesTrend}
          badge={allTimeBadge}
          compareLabel={salesTrend ? tx('গত সময়ের তুলনায়', 'vs previous period') : null}
          hint={
            reportRefunded > 0
              ? `${tx('বাতিল ছাড়া', 'Excluding cancelled')} · ${tx('রিফান্ড বাদে', 'net of refunds')}`
              : tx('বাতিল ছাড়া', 'Excluding cancelled')
          }
          linkTo="/admin/reports"
          linkLabel={tx('রিপোর্ট দেখুন', 'View report')}
        />
        <KpiCard
          icon={Package}
          tone="gold"
          title={tx('মোট পণ্য', 'Total Products')}
          value={<AnimatedNumber value={allProducts.length} />}
          badge={productBadge}
          hint={tx('ক্যাটালগে মোট', 'In catalog')}
          linkTo="/admin/products"
          linkLabel={tx('পণ্য দেখুন', 'View products')}
        />
        <KpiCard
          icon={ShoppingBag}
          tone="copper"
          title={tx('মোট অর্ডার', 'Total Orders')}
          value={<AnimatedNumber value={rangeOrders.length} />}
          trend={ordersTrend}
          badge={allTimeBadge}
          compareLabel={ordersTrend ? tx('গত সময়ের তুলনায়', 'vs previous period') : null}
          hint={`${reportDelivered} ${tx('ডেলিভারি সম্পন্ন', 'Delivered')} · ${reportPending} ${tx('অপেক্ষমাণ', 'Pending')}`}
          linkTo="/admin/orders"
          linkLabel={tx('অর্ডার দেখুন', 'View orders')}
        />
        <KpiCard
          icon={Users}
          tone="cream"
          title={tx('কাস্টমার', 'Customers')}
          value={<AnimatedNumber value={reportCustomers} />}
          trend={customersTrend}
          badge={allTimeBadge}
          compareLabel={customersTrend ? tx('গত সময়ের তুলনায়', 'vs previous period') : null}
          hint={tx('বাতিল ছাড়া অর্ডার থেকে', 'From non-cancelled orders')}
          linkTo="/admin/users"
          linkLabel={tx('কাস্টমার দেখুন', 'View customers')}
        />
      </div>

      {/* Selected-period summary: orders, sales, expenses, profit */}
      <section className="glass-card mb-5 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0E6DA] px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF1E3] text-[#C0560A] ring-1 ring-[#F8DCC2]">
              <CalendarDays size={19} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-[#222831] sm:text-base">
                {isToday
                  ? tx('আজকের সারসংক্ষেপ', "Today's Summary")
                  : tx('রিপোর্ট সারসংক্ষেপ', 'Report Summary')}
              </h2>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#7A7067]">
                {isToday
                  ? tx(
                      'আজকের অর্ডার, বিক্রয়, খরচ ও মুনাফা এক নজরে',
                      'Today’s orders, sales, expenses and profit at a glance'
                    )
                  : tx(
                      'নির্বাচিত সময়ের অর্ডার, বিক্রয়, খরচ ও মুনাফা এক নজরে',
                      'Orders, sales, expenses and profit for the selected period'
                    )}
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4">
          {summaryItems.map((item, index) => {
            const Icon = item.icon
            const cellBorders = [
              index % 2 === 1 ? 'border-l border-[#F0E6DA]' : '',
              index >= 2 ? 'border-t border-[#F0E6DA] lg:border-t-0' : '',
              index === 2 ? 'lg:border-l lg:border-[#F0E6DA]' : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <div key={item.label} className={`min-w-0 p-4 sm:p-5 ${cellBorders}`}>
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ${item.tile}`}
                  >
                    <Icon size={14} />
                  </span>
                  <p className="truncate text-[11.5px] font-medium text-[#7A7067]">{item.label}</p>
                </div>
                <p className="mt-2.5 break-words text-[20px] font-extrabold leading-none tracking-tight text-[#222831] tabular-nums sm:text-[23px]">
                  {item.value}
                </p>
                <p className="mt-1.5 truncate text-[10.5px] text-[#8A7B6E]">{item.hint}</p>
              </div>
            )
          })}
        </div>
      </section>

      {/* Performance + delivery gauge */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="glass-card min-w-0 p-4 sm:p-5 xl:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-bold tracking-tight text-[#222831] sm:text-[17px]">
                {tx('পারফরম্যান্স', 'Performance')}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#7A7067]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-gradient-to-br from-[#F48721] to-[#C0560A] shadow-[0_0_6px_rgba(244,135,33,0.4)]" />
                  {tx('বিক্রয়', 'Sales')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#18864B] shadow-[0_0_6px_rgba(24,134,75,0.4)]" />
                  {tx('অর্ডার', 'Orders')}
                </span>
              </div>
            </div>
            <label className="relative inline-flex items-center">
              <span className="sr-only">{tx('চার্টের সময়কাল', 'Chart period')}</span>
              <select
                value={chartPeriod}
                onChange={(event) => setChartPeriod(event.target.value)}
                className="dash-select cursor-pointer rounded-xl border border-[#EADFD2] bg-white py-2 pl-3 pr-8 text-[11.5px] font-medium text-[#222831] shadow-[0_1px_2px_rgba(34,40,49,0.04)] transition hover:border-[#F48721]/60 focus:border-[#C0560A] focus:outline-none focus:ring-2 focus:ring-[#C0560A]/15"
              >
                {chartPeriodOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-2.5 text-[#7A7067]"
              />
            </label>
          </div>
          <PerformanceChart buckets={performanceBuckets} period={chartPeriod} tx={tx} />
        </section>

        <section className="glass-card flex min-w-0 flex-col p-4 sm:p-5 xl:col-span-4">
          <div>
            <h2 className="text-[16px] font-bold tracking-tight text-[#222831] sm:text-[17px]">
              {tx('ডেলিভারি সফলতা', 'Delivery Success')}
            </h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[#7A7067]">
              {tx(
                'ডেলিভারি সম্পন্ন বনাম বাতিল অর্ডারের অনুপাত',
                'Delivered vs cancelled orders in this period'
              )}
            </p>
          </div>

          <div className="mt-3 flex-1">
            <DeliveryGauge
              percent={successRate}
              label={tx('ডেলিভারি সম্পন্ন অর্ডার', 'Delivered orders')}
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {[
              {
                label: tx('এই সপ্তাহ', 'This week'),
                count: thisWeekCount,
                trend: thisWeekTrend,
                hint: tx('গত সপ্তাহের তুলনায়', 'vs last week'),
              },
              {
                label: tx('গত সপ্তাহ', 'Last week'),
                count: lastWeekCount,
                trend: lastWeekTrend,
                hint: tx('আগের সপ্তাহের তুলনায়', 'vs week before'),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#EFE4D8] bg-[#FBF7F1] p-3"
              >
                <p className="truncate text-[10.5px] font-medium text-[#7A7067]">{item.label}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-[18px] font-bold leading-none tracking-tight text-[#222831] tabular-nums">
                    <AnimatedNumber value={item.count} />
                  </p>
                  <TrendPill trend={item.trend} />
                </div>
                <p className="mt-1.5 truncate text-[10px] text-[#8A7B6E]">{item.hint}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Recent orders + order status */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="glass-card overflow-hidden xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0E6DA] px-4 py-4 sm:px-5">
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold tracking-tight text-[#222831] sm:text-[17px]">
                {tx('সাম্প্রতিক অর্ডার', 'Recent Orders')}
              </h2>
              <p className="mt-0.5 text-[11.5px] text-[#7A7067]">
                {tx('সর্বশেষ অর্ডারগুলো এক নজরে', 'Your latest orders at a glance')}
              </p>
            </div>
            <Link
              to="/admin/orders"
              className="dash-focus inline-flex items-center gap-1 rounded-lg text-[12px] font-semibold text-[#C0560A] transition hover:gap-1.5 hover:text-[#9E4508]"
            >
              {tx('সব অর্ডার দেখুন', 'View all orders')}
              <ArrowRight size={14} />
            </Link>
          </div>

          {recentOrders.length > 0 ? (
            <ul className="divide-y divide-[#F2EAE1]">
              {recentOrders.map((order, index) => {
                const customerName =
                  order.userName || order.shippingAddress?.fullName || tx('অতিথি', 'Guest')
                const initial = String(customerName).trim().charAt(0).toUpperCase() || 'G'
                const meta = STATUS_META[order.status] || STATUS_META.Pending
                const statusLabel = isEn
                  ? EN_STATUS_LABELS[order.status] || order.status
                  : ORDER_STATUS_LABELS[order.status] || order.status
                return (
                  <li key={order.id}>
                    <Link
                      to="/admin/orders"
                      className="dash-focus flex items-center gap-3 px-4 py-3.5 transition hover:bg-[#FDF7F0] sm:px-5"
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[12px] font-bold ring-1 ${
                          index === 0
                            ? 'bg-[#FFF1E3] text-[#C0560A] ring-[#F8DCC2]'
                            : 'bg-[#F6F0E9] text-[#6B6259] ring-[#EAE0D5]'
                        }`}
                      >
                        {initial}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-[#222831]" data-no-i18n>
                          #{order.id}
                        </p>
                        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-[#7A7067]">
                          <span className="truncate" data-no-i18n>
                            {customerName}
                          </span>
                          <span className="text-[#C9BDB0]">·</span>
                          <span className="inline-flex shrink-0 items-center gap-1">
                            <Clock3 size={11} className="hidden sm:block" />
                            {formatOrderDate(order.createdAt || order.created_at)}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <p className="text-[12.5px] font-bold text-[#222831] tabular-nums" data-no-i18n>
                          {formatTaka(orderNetTotal(order))}
                        </p>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold leading-none ring-1 ${meta.chip} ${meta.text}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1E3] text-[#C0560A] ring-1 ring-[#F8DCC2]">
                <ShoppingBag size={22} />
              </span>
              <p className="text-sm font-semibold text-[#222831]">
                {tx('এখনো কোনো অর্ডার নেই', 'No orders yet')}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#7A7067]">
                {tx(
                  'নতুন অর্ডার এলে এখানেই সবচেয়ে আগে দেখা যাবে।',
                  'New orders will show up here first.'
                )}
              </p>
            </div>
          )}
        </section>

        <section className="glass-card min-w-0 p-4 sm:p-5 xl:col-span-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF1E3] text-[#C0560A] ring-1 ring-[#F8DCC2]">
                <ListChecks size={19} />
              </span>
              <div className="min-w-0">
                <h2 className="text-[16px] font-bold tracking-tight text-[#222831] sm:text-[17px]">
                  {tx('অর্ডারের অবস্থা', 'Order Status')}
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#7A7067]">
                  {tx('সব অর্ডারের বর্তমান অবস্থা এক নজরে', 'Current status of all orders')}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-[#EFE4D7] bg-[#FBF7F1] px-2.5 py-1 text-[10.5px] font-semibold text-[#6B6259] tabular-nums">
              {totalAllOrders.toLocaleString('en-US')} {tx('টি অর্ডার', 'orders')}
            </span>
          </div>

          <ul className="mt-5 space-y-4">
            {ORDER_STATUSES.map((status) => {
              const count = statusCounts[status] || 0
              const percent = totalAllOrders > 0 ? (count / totalAllOrders) * 100 : 0
              const meta = STATUS_META[status] || STATUS_META.Pending
              const label = isEn ? EN_STATUS_LABELS[status] || status : ORDER_STATUS_LABELS[status] || status
              return (
                <li key={status}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2.5 text-[12.5px] text-[#3F4650]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.dot, boxShadow: `0 0 6px ${meta.dot}55` }}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2.5 text-[11px] text-[#7A7067]">
                      <span className="min-w-[26px] text-right text-[12.5px] font-bold text-[#222831] tabular-nums">
                        {count}
                      </span>
                      <span className="w-8 text-right tabular-nums">{Math.round(percent)}%</span>
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#F3ECE4]">
                    <div
                      className="h-full rounded-full transition-[width] duration-700 ease-out"
                      style={{
                        width: `${count > 0 ? Math.max(percent, 3) : 0}%`,
                        background: `linear-gradient(90deg, ${meta.barFrom}, ${meta.barTo})`,
                        boxShadow: count > 0 ? `0 0 8px ${meta.dot}40` : 'none',
                      }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#EFE4D7] bg-[#FBF7F1] px-3.5 py-2.5 text-[11px] text-[#7A7067]">
            <span className="inline-flex items-center gap-2">
              <PackageCheck size={14} className="text-emerald-700" />
              {tx('ডেলিভারি সম্পন্ন', 'Delivered')}
            </span>
            <span className="font-semibold text-[#222831] tabular-nums">
              {(statusCounts.Delivered || 0).toLocaleString('en-US')}
            </span>
          </div>
        </section>
      </div>
    </div>
  )
}

export default AdminDashboard
