import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { pullStore, saveStore } from '../services/store'

const ProductsContext = createContext()
const STORAGE_KEY = 'gb_products'

const readSavedProducts = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === null) return null
    const parsed = JSON.parse(saved)
    // An empty list is valid data ("the shop has no products yet"), so it must
    // not be treated as "nothing stored" and replaced with the demo catalog.
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

// The shop starts empty. Bundled demo products are never loaded automatically,
// otherwise products the admin never created (or already deleted) would come
// back after every reload.
const loadInitialProducts = () => {
  const saved = readSavedProducts()
  if (saved) return saved
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([]))
  } catch {
    /* ignore */
  }
  return []
}

export const useProducts = () => {
  const context = useContext(ProductsContext)
  if (!context) {
    throw new Error('useProducts must be used within a ProductsProvider')
  }
  return context
}

export const ProductsProvider = ({ children }) => {
  const [products, setProducts] = useState(loadInitialProducts)
  const firstRun = useRef(true)

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    saveStore('products', products)
  }, [products])

  useEffect(() => {
    const reload = (event) => {
      const keys = event?.detail
      if (Array.isArray(keys) && keys.length > 0 && !keys.includes('products')) return
      try {
        const saved = localStorage.getItem(STORAGE_KEY)
        const parsed = saved ? JSON.parse(saved) : null
        if (Array.isArray(parsed)) setProducts(parsed)
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('gb:remote', reload)
    return () => window.removeEventListener('gb:remote', reload)
  }, [])

  const addProduct = (product) => {
    const newProduct = {
      ...product,
      id: Date.now(),
      createdAt: new Date().toISOString(),
      gallery: product.gallery?.length ? product.gallery : [product.image].filter(Boolean),
    }
    setProducts((prev) => [newProduct, ...prev])
    return newProduct
  }

  const updateProduct = (id, updatedProduct) => {
    setProducts((prev) =>
      prev.map((p) =>
        String(p.id) === String(id) ? { ...p, ...updatedProduct, id: p.id } : p
      )
    )
  }

  const deleteProduct = (id) => {
    setProducts((prev) => prev.filter((p) => String(p.id) !== String(id)))
  }

  // Bulk replace used by the "move images to storage" migration.
  const replaceProducts = (next) => {
    const list = Array.isArray(next) ? next : []
    setProducts(list)
    saveStore('products', list)
    return list
  }

  const getProductById = (id) => products.find((p) => String(p.id) === String(id))

  const getProductBySlug = (slug) => products.find((p) => p.slug === slug)

  const getProduct = (slugOrId) =>
    products.find((p) => p.slug === slugOrId) || getProductById(slugOrId)

  const getProductsByCategory = (categorySlug) =>
    products.filter((p) => p.category === categorySlug)

  const getProductsBySubcategory = (categorySlug, subSlug) =>
    products.filter((p) => p.category === categorySlug && p.subcategory === subSlug)

  const getProductsByBrand = (brandName) =>
    products.filter((p) => (p.brand || '').toLowerCase() === String(brandName).toLowerCase())

  // Normalise both the product text and the typed query the same way so cases,
  // punctuation and extra spaces never block a match ("65W-PD" == "65w pd").
  const normalizeSearchText = (value) =>
    String(value || '')
      .toLowerCase()
      .replace(/[\u200b-\u200d\ufeff]/g, ' ')
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  // Descriptions, SKUs and tags are indexed too: customers often paste a whole
  // product heading (or the supplier's copy) into the search box, and name-only
  // matching used to answer 0 results for a product that clearly exists.
  const searchIndex = useMemo(
    () =>
      (Array.isArray(products) ? products : []).map((product) => ({
        product,
        text: normalizeSearchText(
          [
            product.name,
            product.name_bn,
            product.description,
            product.description_bn,
            product.category,
            product.subcategory,
            product.brand,
            product.sku,
            product.supplierSku,
            product.unit,
            ...(Array.isArray(product.tags) ? product.tags : []),
          ]
            .filter(Boolean)
            .join(' ')
        ),
      })),
    [products]
  )

  const searchProducts = (query) => {
    const q = normalizeSearchText(query)
    if (!q) return products
    let words = q.split(' ')
    // A pasted block of text can be hundreds of words long; matching every one
    // of them is brittle. The first words are almost always the product name,
    // so they are enough to find it.
    if (words.length > 12) words = words.slice(0, 12)
    return searchIndex.filter(({ text }) => words.every((word) => text.includes(word))).map(({ product }) => product)
  }

  // Manual retry for the catalog when the first cloud pull failed (offline /
  // transient Supabase error). Re-pulls remote rows and tells every provider to
  // reload from the refreshed local cache.
  const refreshProducts = async () => {
    try {
      await pullStore()
    } catch {
      /* the status is reflected by the reloaded cache below */
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      const parsed = saved ? JSON.parse(saved) : null
      if (Array.isArray(parsed)) setProducts(parsed)
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('gb:remote'))
  }

  const getRelatedProducts = (product, limit = 8) => {
    if (!product) return []
    const siblings = products.filter(
      (p) => String(p.id) !== String(product.id) && p.category === product.category
    )
    const rest = products.filter(
      (p) => String(p.id) !== String(product.id) && p.category !== product.category
    )
    return [...siblings, ...rest].slice(0, limit)
  }

  return (
    <ProductsContext.Provider
      value={{
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        replaceProducts,
        getProductById,
        getProductBySlug,
        getProduct,
        getProductsByCategory,
        getProductsBySubcategory,
        getProductsByBrand,
        searchProducts,
        getRelatedProducts,
        refreshProducts,
      }}
    >
      {children}
    </ProductsContext.Provider>
  )
}
