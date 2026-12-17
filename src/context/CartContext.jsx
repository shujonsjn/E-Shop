import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { useSettings } from './SettingsContext'
import { useLanguage } from '../i18n/LanguageContext'
import { trackAddToCart } from '../utils/analytics'
import { recordProductInterest } from '../services/recommendations'
import { lineKey, makeLineKey } from '../utils/variants'

const CartContext = createContext()
const STORAGE_KEY = 'gb_cart'
const COUPON_KEY = 'gb_coupon'

const readJSON = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

// A cart line is identified by its key. Older saved carts only have `id`, so
// the key is rebuilt from the stored size/colour when `cartKey` is missing.
const matchesLine = (item, key) => {
  if (key === null || key === undefined) return false
  const wanted = String(key)
  if (lineKey(item) === wanted) return true
  // Backwards compatibility: callers that still pass a bare product id.
  return wanted === String(item.id) && !wanted.includes('::')
}

export const useCart = () => {
  const context = useContext(CartContext)
  if (!context) {
    throw new Error('useCart must be used within a CartProvider')
  }
  return context
}

export const CartProvider = ({ children }) => {
  const { settings } = useSettings()
  const { t, tx } = useLanguage()
  const [cartItems, setCartItems] = useState(() => {
    const saved = readJSON(STORAGE_KEY, [])
    return Array.isArray(saved) ? saved : []
  })
  const [coupon, setCoupon] = useState(() => readJSON(COUPON_KEY, null))
  const [isCartOpen, setIsCartOpen] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cartItems))
    } catch {
      /* ignore */
    }
  }, [cartItems])

  useEffect(() => {
    try {
      if (coupon) localStorage.setItem(COUPON_KEY, JSON.stringify(coupon))
      else localStorage.removeItem(COUPON_KEY)
    } catch {
      /* ignore */
    }
  }, [coupon])

  // Cart lines are keyed by product + chosen size + chosen colour, so the same
  // product in two sizes stays two separate lines instead of silently merging.
  const addToCart = (product, quantity = 1, options = {}) => {
    const qty = Math.max(1, Math.floor(Number(quantity) || 1))
    const size = String(options?.size || '').trim()
    const color = String(options?.color || '').trim()
    const cartKey = makeLineKey(product.id, { size, color })
    trackAddToCart(product, qty)
    // Cart activity is the strongest taste signal for "Just For You".
    recordProductInterest(product, 'cart')
    const existing = cartItems.find((item) => lineKey(item) === cartKey)
    setCartItems((prev) => {
      const found = prev.find((item) => lineKey(item) === cartKey)
      if (found) {
        return prev.map((item) =>
          lineKey(item) === cartKey ? { ...item, quantity: item.quantity + qty } : item
        )
      }
      return [...prev, { ...product, size, color, cartKey, quantity: qty }]
    })
    toast.success(
      existing
        ? tx(`${product.name} — quantity updated`, `${product.name} — পরিমাণ আপডেট হয়েছে`)
        : qty > 1
          ? tx(`Added ${qty} × ${product.name}`, `${product.name} — ${qty}টি যোগ করা হয়েছে`)
          : tx(`${product.name} added to cart`, `${product.name} কার্টে যোগ হয়েছে`)
    )
  }

  // `key` is the cart line key (product + size + colour). Legacy callers pass a
  // plain product id, which still matches the first line of that product.
  const removeFromCart = (key) => {
    setCartItems((prev) => prev.filter((item) => !matchesLine(item, key)))
    toast.success(tx('Removed from cart', 'কার্ট থেকে সরানো হয়েছে'))
  }

  const updateQuantity = (key, quantity) => {
    const qty = Math.floor(Number(quantity) || 0)
    if (qty <= 0) {
      removeFromCart(key)
      return
    }
    setCartItems((prev) =>
      prev.map((item) => (matchesLine(item, key) ? { ...item, quantity: qty } : item))
    )
  }

  const increaseQuantity = (key) => {
    const item = cartItems.find((i) => matchesLine(i, key))
    if (item) updateQuantity(lineKey(item), item.quantity + 1)
  }

  const decreaseQuantity = (key) => {
    const item = cartItems.find((i) => matchesLine(i, key))
    if (item) updateQuantity(lineKey(item), item.quantity - 1)
  }

  const clearCart = () => {
    setCartItems([])
    setCoupon(null)
  }

  const getCartTotal = () =>
    cartItems.reduce((total, item) => total + Number(item.price || 0) * item.quantity, 0)

  const getCartCount = () => cartItems.reduce((count, item) => count + item.quantity, 0)

  const getItemQuantity = (key) => {
    const item = cartItems.find((i) => matchesLine(i, key))
    return item ? item.quantity : 0
  }

  const subtotal = getCartTotal()

  const applyCoupon = (code) => {
    const normalized = String(code || '').trim().toUpperCase()
    const allCoupons = Array.isArray(settings?.coupons) ? settings.coupons : []
    const found = allCoupons.find((c) => String(c.code || '').toUpperCase() === normalized)
    if (!found) return { ok: false, message: t('cart.invalidCoupon') }
    if (found.expiryDate) {
      const today = new Date()
      const exp = new Date(found.expiryDate)
      if (exp < new Date(today.toDateString())) {
        return { ok: false, message: t('cart.couponExpired') }
      }
    }
    const minOrder = found.minOrder || found.min || 0
    if (subtotal < minOrder) {
      return {
        ok: false,
        message: t('cart.couponMinOrder', { amount: Number(minOrder).toLocaleString('en-US') }),
      }
    }
    const normalizedCoupon = {
      code: found.code,
      type: found.discountType === 'percent' ? 'percent' : found.discountType === 'fixed' ? 'flat' : found.type,
      value: found.discountValue || found.value,
      min: minOrder,
      label: found.label || (found.discountType === 'percent' ? `${found.discountValue}% off` : `৳${found.discountValue} off`),
    }
    setCoupon(normalizedCoupon)
    return { ok: true, message: `${found.code} — ${t('cart.couponApplied')}`, coupon: normalizedCoupon }
  }

  const removeCoupon = () => setCoupon(null)

  const discount = useMemo(() => {
    if (!coupon) return 0
    if (coupon.type === 'flat') return Math.min(coupon.value, subtotal)
    if (coupon.type === 'percent') return Math.round((subtotal * coupon.value) / 100)
    return 0
  }, [coupon, subtotal])

  const freeDelivery = coupon?.type === 'shipping'

  const openCart = () => setIsCartOpen(true)
  const closeCart = () => setIsCartOpen(false)
  const toggleCart = () => setIsCartOpen((open) => !open)

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        removeFromCart,
        updateQuantity,
        increaseQuantity,
        decreaseQuantity,
        clearCart,
        getCartTotal,
        getCartCount,
        getItemQuantity,
        subtotal,
        coupon,
        applyCoupon,
        removeCoupon,
        discount,
        freeDelivery,
        isCartOpen,
        openCart,
        closeCart,
        toggleCart,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}
