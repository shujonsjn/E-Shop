// Filters shown under "Product Flag" on the shop page. The ids are tied to
// the matching logic in src/pages/Products.jsx; admins can rename each flag
// and turn it on/off from Admin -> Site Content -> Shop Flags.
export const DEFAULT_PRODUCT_FLAGS = [
  { id: 'offered', en: 'On sale', bn: 'ছাড়ে আছে', enabled: true },
  { id: 'best', en: 'Best selling', bn: 'বেস্ট সেলিং', enabled: true },
  { id: 'new', en: 'New arrivals', bn: 'নতুন এসেছে', enabled: true },
  { id: 'organic', en: 'Organic', bn: 'অর্গানিক', enabled: true },
  { id: 'premium', en: 'Premium', bn: 'প্রিমিয়াম', enabled: true },
  { id: 'inStock', en: 'In stock only', bn: 'শুধু স্টকে থাকা', enabled: true },
]

// Saved settings may be missing flags (older stores) or partial, so always
// rebuild from the fixed id order and fill blanks from the defaults.
export const normalizeProductFlags = (saved) => {
  const list = Array.isArray(saved) ? saved : []
  return DEFAULT_PRODUCT_FLAGS.map((def) => {
    const found = list.find((item) => item && item.id === def.id)
    if (!found) return { ...def }
    const en = typeof found.en === 'string' ? found.en.trim() : ''
    const bn = typeof found.bn === 'string' ? found.bn.trim() : ''
    return {
      id: def.id,
      en: en || def.en,
      bn: bn || def.bn,
      enabled: found.enabled !== false,
    }
  })
}
