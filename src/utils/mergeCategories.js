import { categories as defaultCategories } from '../data/catalog'
import { categoryNameBn } from '../../shared/category-translations.js'

const STORAGE_KEY = 'gb_admin_categories'

// Kept for backwards compatibility. Older builds tried to "repair" the
// category list by restoring the whole demo catalog whenever every demo
// category had been deleted — which is exactly why deleted categories kept
// coming back. Nothing should be repaired automatically anymore.
export const runCategoryMigration = () => {}

// Categories that contain no product would open an empty collection page. The
// demo leftovers (Shoes, Bags, ABC) disappear automatically until the admin
// adds a product to them. "includeEmpty" is for the admin screens, which must
// still list every category so a new one can be created before its products.
const filterByProducts = (categories, includeEmpty) => {
  if (includeEmpty) return categories
  let products = []
  try {
    const raw = localStorage.getItem('gb_products')
    products = raw ? JSON.parse(raw) : []
  } catch {
    products = []
  }
  if (!Array.isArray(products) || products.length === 0) return categories
  const used = new Set(products.map((product) => product.category).filter(Boolean))
  return categories.filter(
    (category) =>
      used.has(category.slug) ||
      (category.children || []).some((child) => used.has(child.slug))
  )
}

const localizeChild = (child) => ({
  ...child,
  name_bn: categoryNameBn(child.name || child.slug || '', child.name_bn),
})

// Turn every stored sub-category row into a bilingual { name, name_bn } pair.
// Used by the admin panel to heal older rows that saved English in name_bn.
export const localizeStoredCategories = (list) => {
  if (!Array.isArray(list)) return { categories: list, changed: false }
  const localizeItem = (item) => {
    if (typeof item === 'string') {
      const name = item.trim()
      if (!name) return item
      const bangla = categoryNameBn(name, '')
      return {
        slug: name.toLowerCase().replace(/\s+/g, '-'),
        name,
        name_bn: bangla && bangla !== name ? bangla : '',
      }
    }
    if (!item || typeof item !== 'object') return item
    const name = item.name || item.slug || ''
    const bangla = categoryNameBn(name, item.name_bn)
    return bangla !== (item.name_bn || '')
      ? { ...item, name_bn: bangla === name ? '' : bangla }
      : item
  }
  const categories = list.map((category) => {
    if (!category || typeof category !== 'object') return category
    const name = category.name || category.slug || ''
    const bangla = categoryNameBn(name, category.name_bn)
    const next = {
      ...category,
      name_bn: bangla === name ? category.name_bn || '' : bangla,
    }
    const source = Array.isArray(category.children) && category.children.length > 0
      ? category.children
      : Array.isArray(category.subcategoryList) && category.subcategoryList.length > 0
        ? category.subcategoryList
        : Array.isArray(category.subcategories)
          ? category.subcategories
          : []
    if (source.length > 0) {
      const children = source.map(localizeItem).filter(Boolean)
      next.children = children
      next.subcategoryList = children
      next.subcategories = children.map((child) =>
        typeof child === 'string' ? child : child.name
      )
    }
    return next
  })
  return { categories, changed: JSON.stringify(categories) !== JSON.stringify(list) }
}

export const getMergedCategories = ({ includeEmpty = false } = {}) => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)

    const safeImage = (value, fallback = '') => {
      if (!value) return fallback
      if (typeof value !== 'string') return fallback
      // Old demo images lived on a CDN that no longer serves the shop. Showing
      // them would break every category card, so drop them entirely.
      if (/cdn\.ghorerbazar\.com/.test(value)) return ''
      return value
    }

    const buildChildren = (c) => {
      if (Array.isArray(c.children) && c.children.length > 0) {
        return c.children.map((ch) => localizeChild({ ...ch }))
      }
      const list = Array.isArray(c.subcategoryList)
        ? c.subcategoryList
        : Array.isArray(c.subcategories)
          ? c.subcategories
          : []
      return list
        .filter(Boolean)
        .map((sub) => {
          if (typeof sub === 'string') {
            return {
              slug: sub.toLowerCase().replace(/\s+/g, '-'),
              name: sub,
              name_bn: categoryNameBn(sub, ''),
            }
          }
          return {
            ...sub,
            slug: sub.slug || String(sub.name || '').toLowerCase().replace(/\s+/g, '-'),
            name: sub.name || sub.slug || '',
            name_bn: categoryNameBn(sub.name || sub.slug || '', sub.name_bn),
          }
        })
        .filter((sub) => sub.slug)
    }

    // Once the admin has saved categories, that list is the source of truth
    // (synced through Supabase). The bundled demo categories are only used
    // before anything is saved, so deleted categories never come back — not
    // even on another device/phone.
    if (saved) {
      const adminCats = JSON.parse(saved)
      if (Array.isArray(adminCats)) {
        const mapped = adminCats
          .filter((c) => c && c.slug)
          .map((c) => {
            const children = buildChildren(c)
            return {
              ...c,
              name_bn: categoryNameBn(c.name || c.slug, c.name_bn),
              image: safeImage(c.image),
              children,
              // Keep the older aliases in step with the localized children so
              // admin screens and pickers never fall back to English labels.
              subcategoryList: children,
              subcategories: children.map((child) => child.name),
            }
          })
        return filterByProducts(mapped, includeEmpty)
      }
    }
    // Nothing saved yet: fall back to the bundled demo categories.
    const demo = defaultCategories
      .filter((c) => c && c.slug)
      .map((c) => ({
        ...c,
        name_bn: categoryNameBn(c.name || c.slug, c.name_bn),
        image: safeImage(c.image),
        children: Array.isArray(c.children)
          ? c.children.map((ch) => localizeChild({ ...ch }))
          : [],
      }))
    return filterByProducts(demo, includeEmpty)
  } catch {
    return []
  }
}
