// Order confirmation call (Twilio IVR) settings shared by the admin panel and
// the serverless call backend. Keep this file free of Node-only imports so the
// browser bundle can use the same defaults, phone normalisers and window rules.

export const DEFAULT_CONFIRM_CALL = {
  enabled: false,
  // A separate helpline number used by IVR option 3. Empty hides that option.
  helplineNumber: '',
  // Call window in Asia/Dhaka (24-hour clock). Calls outside it wait for the
  // next window. Setting startHour === endHour keeps the window always open.
  startHour: 10,
  endHour: 21,
  maxAttempts: 3,
  retryGapMinutes: 15,
  // Spoken before the fixed menu "১ / ২ / ৩". Placeholders: {id}, {total}, {name}.
  greeting: 'কিনিল থেকে বলছি। আপনার অর্ডার নম্বর {id}, মোট {total} টাকা।',
  // Default target for the admin "Test call" button.
  testNumber: '',
}

export const CONFIRM_CALL_MENU_BN = {
  confirm: 'কনফার্ম করতে ১ চাপুন।',
  cancel: 'বাতিল করতে ২ চাপুন।',
  helpline: 'আমাদের হেল্পলাইনে কথা বলতে ৩ চাপুন।',
}

export const CONFIRM_CALL_MENU_EN = {
  confirm: 'Press 1 to confirm.',
  cancel: 'Press 2 to cancel.',
  helpline: 'Press 3 to talk to our helpline.',
}

export const CALL_PHRASES_BN = {
  confirmed: 'ধন্যবাদ, আপনার অর্ডার কনফার্ম করা হয়েছে।',
  cancelled: 'আপনার অর্ডার বাতিল করা হয়েছে। ধন্যবাদ।',
  transferring: 'আপনাকে আমাদের হেল্পলাইনে যুক্ত করা হচ্ছে। একটু অপেক্ষা করুন।',
  helplineUnavailable:
    'দুঃখিত, এই মুহূর্তে কেউ উত্তর দিচ্ছেন না। আমরা শীঘ্রই আবার যোগাযোগ করব।',
  noInput: 'কোনো সাড়া পাওয়া যায়নি। ধন্যবাদ।',
  alreadyProcessed: 'এই অর্ডারটি আগেই প্রক্রিয়া করা হয়েছে। ধন্যবাদ।',
}

export const CALL_PHRASES_EN = {
  confirmed: 'Thank you, your order has been confirmed.',
  cancelled: 'Your order has been cancelled. Thank you.',
  transferring: 'Connecting you to our helpline. Please wait.',
  helplineUnavailable:
    'Sorry, nobody is available on the helpline right now. We will contact you soon.',
  noInput: 'We did not receive any input. Thank you.',
  alreadyProcessed: 'This order has already been processed. Thank you.',
}

const clampInt = (value, min, max, fallback) => {
  const number = Math.round(Number(value))
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

export const normalizeConfirmCallSettings = (input) => {
  const raw = input && typeof input === 'object' ? input : {}
  return {
    enabled: raw.enabled === true,
    helplineNumber: String(raw.helplineNumber || '')
      .trim()
      .slice(0, 24),
    startHour: clampInt(raw.startHour, 0, 23, DEFAULT_CONFIRM_CALL.startHour),
    endHour: clampInt(raw.endHour, 0, 23, DEFAULT_CONFIRM_CALL.endHour),
    maxAttempts: clampInt(raw.maxAttempts, 1, 5, DEFAULT_CONFIRM_CALL.maxAttempts),
    retryGapMinutes: clampInt(
      raw.retryGapMinutes,
      1,
      720,
      DEFAULT_CONFIRM_CALL.retryGapMinutes
    ),
    greeting:
      String(raw.greeting || '')
        .trim()
        .slice(0, 400) || DEFAULT_CONFIRM_CALL.greeting,
    testNumber: String(raw.testNumber || '')
      .trim()
      .slice(0, 24),
  }
}

// Bangladesh mobile number in E.164 (+8801XXXXXXXXX), or '' when invalid.
// Deliberately strict: confirmation calls must never go to a half-typed number.
export const normalizeBdMobile = (value) => {
  let digits = String(value || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('880')) digits = digits.slice(3)
  else if (digits.startsWith('0')) digits = digits.slice(1)
  if (!/^1[3-9]\d{8}$/.test(digits)) return ''
  return `+880${digits}`
}

// Lenient E.164 normaliser for the helpline, Twilio caller id and test calls.
// Accepts local Bangladesh formats ("017...", "02...") as well as +E.164.
export const normalizePhoneE164 = (value) => {
  const text = String(value || '').trim()
  let digits = text.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (text.startsWith('+')) return `+${digits}`.slice(0, 17)
  if (digits.startsWith('880')) return `+${digits}`.slice(0, 17)
  if (digits.startsWith('0')) return `+880${digits.slice(1)}`.slice(0, 17)
  if (/^1[3-9]\d{8}$/.test(digits)) return `+880${digits}`
  return `+${digits}`.slice(0, 17)
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'

export const toBanglaDigits = (value) =>
  String(value ?? '').replace(/\d/g, (digit) => BN_DIGITS[Number(digit)])

const fillTemplate = (template, order, { banglaDigits = false } = {}) => {
  const data = order?.data || order || {}
  const total = Number(data.total) || 0
  const totalText = total.toLocaleString('en-US', { maximumFractionDigits: 2 })
  const rendered = String(template || '')
    .replace(/\{id\}/g, String(order?.id ?? ''))
    .replace(/\{total\}/g, totalText)
    .replace(
      /\{name\}/g,
      String(data.fullName || data.shippingAddress?.fullName || '').trim()
    )
  return banglaDigits ? toBanglaDigits(rendered) : rendered
}

const helplineOf = (settings) =>
  normalizePhoneE164(normalizeConfirmCallSettings(settings).helplineNumber)

// Bangla greeting for TTS: admin intro + fixed menu. Option 3 is only announced
// when a helpline number is configured.
export const buildOrderGreeting = (settings, order) => {
  const s = normalizeConfirmCallSettings(settings)
  const lines = [fillTemplate(s.greeting, order, { banglaDigits: true })]
  lines.push(CONFIRM_CALL_MENU_BN.confirm, CONFIRM_CALL_MENU_BN.cancel)
  if (helplineOf(s)) lines.push(CONFIRM_CALL_MENU_BN.helpline)
  return lines.join(' ')
}

// English fallback used with Twilio <Say> when no Bangla TTS key is configured.
export const buildOrderGreetingEn = (settings, order, siteName = 'Kinile') => {
  const s = normalizeConfirmCallSettings(settings)
  const data = order?.data || {}
  const total = Number(data.total) || 0
  const totalText = total.toLocaleString('en-US', { maximumFractionDigits: 2 })
  const lines = [
    `Hello, this is ${siteName || 'Kinile'}. Your order number ${order?.id ?? ''}, total ${totalText} taka.`,
    CONFIRM_CALL_MENU_EN.confirm,
    CONFIRM_CALL_MENU_EN.cancel,
  ]
  if (helplineOf(s)) lines.push(CONFIRM_CALL_MENU_EN.helpline)
  return lines.join(' ')
}

export const buildTestGreeting = (settings) => {
  const s = normalizeConfirmCallSettings(settings)
  const name = String(s.greeting || '').split('।')[0] || ''
  const lines = [
    `${name ? `${name}। ` : ''}এটি একটি পরীক্ষামূলক (টেস্ট) কল।`,
    CONFIRM_CALL_MENU_BN.confirm,
    CONFIRM_CALL_MENU_BN.cancel,
  ]
  if (helplineOf(s)) lines.push(CONFIRM_CALL_MENU_BN.helpline)
  return lines.join(' ')
}

export const buildTestGreetingEn = (settings) => {
  const s = normalizeConfirmCallSettings(settings)
  const lines = [
    'Hello, this is a test call from your store order confirmation system.',
    CONFIRM_CALL_MENU_EN.confirm,
    CONFIRM_CALL_MENU_EN.cancel,
  ]
  if (helplineOf(s)) lines.push(CONFIRM_CALL_MENU_EN.helpline)
  return lines.join(' ')
}

/* ------------------------------------------------------------ call window */

// Bangladesh has no daylight saving time, so Dhaka is always UTC+6.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000

export const dhakaHour = (date = new Date()) => {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_MS)
  return shifted.getUTCHours()
}

export const isWithinCallWindow = (settings, date = new Date()) => {
  const s = normalizeConfirmCallSettings(settings)
  const hour = dhakaHour(date)
  if (s.startHour === s.endHour) return true
  if (s.startHour < s.endHour) return hour >= s.startHour && hour < s.endHour
  return hour >= s.startHour || hour < s.endHour
}

// Next moment inside the call window at or after `date`.
export const nextCallWindowStart = (settings, date = new Date()) => {
  const s = normalizeConfirmCallSettings(settings)
  if (isWithinCallWindow(s, date)) return new Date(date.getTime())
  const dhaka = new Date(date.getTime() + DHAKA_OFFSET_MS)
  const dayShift = dhaka.getUTCHours() < s.startHour ? 0 : 1
  const startUtcMs =
    Date.UTC(
      dhaka.getUTCFullYear(),
      dhaka.getUTCMonth(),
      dhaka.getUTCDate() + dayShift,
      s.startHour,
      0,
      0
    ) - DHAKA_OFFSET_MS
  return new Date(startUtcMs)
}
