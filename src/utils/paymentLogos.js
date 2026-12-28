// Bundled fallback logos for the built-in payment methods. Admins can replace
// any of these from Admin -> Payments -> Payment Methods.
export const PAYMENT_LOGO_DEFAULTS = {
  cod: '/images/payment-logos/cod.svg',
  bkash: '/images/payment-logos/bkash.svg',
  nagad: '/images/payment-logos/nagad.svg',
  rocket: '/images/payment-logos/rocket.svg',
  card: '/images/payment-logos/card.svg',
}

export const defaultPaymentLogo = (key) =>
  PAYMENT_LOGO_DEFAULTS[String(key || '').toLowerCase()] || ''

// Uploaded/configured logo wins; otherwise fall back to the bundled brand mark.
export const paymentLogoFor = (key, method) => {
  const custom = String(method?.logo || '').trim()
  if (custom) return custom
  return defaultPaymentLogo(key)
}
