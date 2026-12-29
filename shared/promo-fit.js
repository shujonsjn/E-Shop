// Fit modes for the home page promo banner strip.
// - auto:    full container width, height follows the image's own ratio (no gaps, no crop)
// - cover:   fixed height, fills width/height and crops the overflow
// - contain: fixed height, whole image visible with letterbox gaps (bg-cream)
// - blur:    fixed height, contain foreground over a blurred copy of the image
export const PROMO_FIT_DEFAULT = 'auto'

export const PROMO_FIT_OPTIONS = [
  {
    value: 'auto',
    label: 'অটো (পুরো প্রস্থ)',
    hint: 'ছবি কাটবে না, দুই পাশে ফাঁকা থাকবে না',
  },
  {
    value: 'cover',
    label: 'কভার',
    hint: 'ফিক্সড উচ্চতা, প্রয়োজনে ছবি কাটবে',
  },
  {
    value: 'contain',
    label: 'কনটেইন',
    hint: 'ফিক্সড উচ্চতা, পাশে ফাঁকা থাকতে পারে',
  },
  {
    value: 'blur',
    label: 'ব্লার ফিল',
    hint: 'ফাঁকা জায়গায় ঝাপসা ব্যাকগ্রাউন্ড',
  },
]

export const PROMO_FIT_VALUES = PROMO_FIT_OPTIONS.map((option) => option.value)

export const normalizePromoFit = (value) =>
  PROMO_FIT_VALUES.includes(value) ? value : PROMO_FIT_DEFAULT

export const promoUsesFixedHeight = (value) => normalizePromoFit(value) !== 'auto'
