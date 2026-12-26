// Shared date-range helpers for admin report summaries and the traffic screen.
// All calendar days are local days (the shop's audience is in Bangladesh), and
// date-only strings stay YYYY-MM-DD so comparisons never shift across timezones.

const pad = (value) => String(value).padStart(2, '0')

export const localDateKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const dateKeyOf = (value) => {
  if (!value) return ''
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : localDateKey(date)
}

export const todayKey = () => localDateKey(new Date())

export const DATE_PRESET_LABELS = [
  { key: 'today', bn: 'আজ', en: 'Today' },
  { key: 'yesterday', bn: 'গতকাল', en: 'Yesterday' },
  { key: '7d', bn: 'শেষ ৭ দিন', en: 'Last 7 days' },
  { key: '30d', bn: 'শেষ ৩০ দিন', en: 'Last 30 days' },
  { key: 'thisMonth', bn: 'এই মাস', en: 'This month' },
  { key: 'all', bn: 'সব সময়', en: 'All time' },
  { key: 'custom', bn: 'কাস্টম তারিখ', en: 'Custom date' },
]

export const createDateRange = (preset = 'today') => {
  if (preset === 'custom') {
    const today = todayKey()
    return { preset: 'custom', from: today, to: today }
  }
  return { preset, from: '', to: '' }
}

export const resolveDateRange = (range, now = new Date()) => {
  const preset = range?.preset || 'today'
  const today = localDateKey(now)

  if (preset === 'all') return { preset: 'all', from: '', to: '' }

  if (preset === 'custom') {
    let from = range?.from || today
    let to = range?.to || today
    if (from && to && from > to) [from, to] = [to, from]
    return { preset: 'custom', from, to }
  }

  if (preset === 'yesterday') {
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    yesterday.setDate(yesterday.getDate() - 1)
    const key = localDateKey(yesterday)
    return { preset: 'yesterday', from: key, to: key }
  }

  if (preset === '7d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    start.setDate(start.getDate() - 6)
    return { preset: '7d', from: localDateKey(start), to: today }
  }

  if (preset === '30d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    start.setDate(start.getDate() - 29)
    return { preset: '30d', from: localDateKey(start), to: today }
  }

  if (preset === 'thisMonth') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    return { preset: 'thisMonth', from: localDateKey(start), to: today }
  }

  return { preset: 'today', from: today, to: today }
}

export const inDateRange = (value, range) => {
  const { from, to } = resolveDateRange(range)
  if (!from && !to) return true
  const key = dateKeyOf(value)
  if (!key) return false
  if (from && key < from) return false
  if (to && key > to) return false
  return true
}

export const formatDateKey = (key, isEn = false) => {
  if (!key) return ''
  const [year, month, day] = String(key).split('-').map(Number)
  if (!year || !month || !day) return String(key)
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return String(key)
  return date.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export const dateRangeSpanLabel = (range, isEn = false) => {
  const { from, to } = resolveDateRange(range)
  if (!from && !to) {
    return isEn ? 'All dates' : 'সব তারিখ'
  }
  if (from === to) return formatDateKey(from, isEn)
  return `${formatDateKey(from, isEn)} – ${formatDateKey(to, isEn)}`
}
