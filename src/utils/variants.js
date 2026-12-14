import { deriveSizes, normalizeColors } from '../../shared/variants-core.js'

/** Sizes stored by the admin, otherwise derived from the supplier copy. */
export const getProductSizes = (product) => {
  if (!product) return []
  const stored = Array.isArray(product.sizes)
    ? product.sizes.map((size) => String(size || '').trim()).filter(Boolean)
    : []
  if (stored.length > 0) return [...new Set(stored)]
  // The admin explicitly cleared the list, so do not re-add supplier sizes.
  if (product.sizesSource === 'admin') return []
  return deriveSizes({
    name: product.name,
    description: `${product.description || ''} ${product.description_bn || ''}`,
  })
}

/** Colour variants stored by the admin or supplied by ResellerHub. */
export const getProductColors = (product) => {
  if (!product) return []
  const stored = normalizeColors(product.colors)
  if (stored.length > 0) return stored
  if (product.colorsSource === 'admin') return []
  return []
}

export const hasProductVariants = (product) =>
  getProductSizes(product).length > 0 || getProductColors(product).length > 0

/** Stable key for one cart line: product + chosen size + chosen colour. */
export const makeLineKey = (productId, { size = '', color = '' } = {}) =>
  `${String(productId ?? '')}::${String(size).trim()}::${String(color).trim()}`

export const lineKey = (item) =>
  item?.cartKey || makeLineKey(item?.id, { size: item?.size, color: item?.color })

export const variantLabel = (item, isBn = true) => {
  const parts = []
  if (item?.size) parts.push(`${isBn ? 'সাইজ' : 'Size'}: ${item.size}`)
  if (item?.color) parts.push(`${isBn ? 'কালার' : 'Color'}: ${item.color}`)
  return parts.join(' · ')
}

export const parseOptionText = (value) =>
  String(value || '')
    .split(/[,،\n|]+/)
    .map((part) => part.trim())
    .filter(Boolean)

/** Comma-separated names → colour objects, keeping any supplier hex codes. */
export const colorsFromNames = (names, existingColors = []) => {
  const existing = normalizeColors(existingColors)
  const parsed = parseOptionText(names).map((name) => {
    const match = existing.find((color) => color.name.toLowerCase() === name.toLowerCase())
    return { name, hex: match?.hex || '' }
  })
  return normalizeColors(parsed)
}
