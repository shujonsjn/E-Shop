import { createContext, useContext, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { adminStoreStatus, pullStoreWithStatus, saveStore, setAdminSignedIn } from '../services/store'
import { useLanguage } from '../i18n/LanguageContext'
import { normalizePhone, isValidBdPhone } from '../utils/phone'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  cancelOrderRemote,
  deleteOrderRemote,
  fetchOrders,
  insertOrder,
  pushOrderUpdate,
  trackOrderRemote,
} from '../services/commerce'
import { forwardOrderToResellerHub } from '../services/resellerhub'

const AuthContext = createContext()

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

// No built-in accounts. A live store must not ship with a known password, and
// the demo customer box used to advertise one right on the login page.
export const AuthProvider = ({ children }) => {
  const { tx } = useLanguage()
  // Admin pages translate Bengali at runtime, so keep those toasts Bengali and
  // let the storefront pick the visitor's language.
  const tr = (en, bn) =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin') ? bn : tx(en, bn)

  // After an admin signs in, reload the full private store (expenses, staff,
  // purchase costs, supplier fields) and refresh mounted providers. Public
  // visitors only ever read the sanitized store_public view.
  const refreshAdminStore = async () => {
    let result = await pullStoreWithStatus()
    if (!result?.failed?.length && !adminStoreStatus().loaded) {
      // A public boot pull may still have been in flight when the session
      // changed; run once more now that the admin session is definitely active.
      result = await pullStoreWithStatus()
    }
    const changed = Array.isArray(result?.changed) ? result.changed : []
    if (changed.length > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gb:remote', { detail: changed }))
      if (changed.some((key) => key === 'categories' || key === 'brands' || key === 'pages')) {
        window.dispatchEvent(new Event('storage'))
      }
    }
    return result
  }

  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('shoeshop_user')
      return savedUser ? JSON.parse(savedUser) : null
    } catch {
      return null
    }
  })

  const [users, setUsers] = useState(() => {
    const demoEmails = new Set(['customer@example.com'])
    const isOldDemoAdmin = (u) =>
      u && u.email === 'admin@shoeshop.com' && u.role === 'admin' && u.password === 'admin123'
    try {
      const savedUsers = localStorage.getItem('shoeshop_users')
      if (savedUsers) {
        const parsed = JSON.parse(savedUsers)
        if (Array.isArray(parsed)) {
          // Strip the old hard-coded demo accounts from any device that still
          // has them cached, so they cannot be used to sign in anymore.
          const cleaned = parsed.filter(
            (u) => u && !demoEmails.has(String(u.email).toLowerCase()) && !isOldDemoAdmin(u)
          )
          if (cleaned.length !== parsed.length) {
            try {
              localStorage.setItem('shoeshop_users', JSON.stringify(cleaned))
            } catch {
              /* ignore */
            }
          }
          return cleaned
        }
      }
    } catch {
      /* ignore */
    }
    return []
  })

  const [orders, setOrders] = useState(() => {
    try {
      const savedOrders = localStorage.getItem('shoeshop_orders')
      return savedOrders ? JSON.parse(savedOrders) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      if (user) localStorage.setItem('shoeshop_user', JSON.stringify(user))
      else localStorage.removeItem('shoeshop_user')
    } catch {
      /* ignore */
    }
  }, [user])

  // Restore (or drop) the secure admin session. Without a Supabase session a
  // cached "admin" local user is cleared, so the panel cannot be entered with
  // a stale localStorage flag alone.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAdminSignedIn(true)
      return
    }
    let alive = true

    const applySession = (session) => {
      if (!alive) return
      const su = session?.user
      if (su) {
        const role = su.app_metadata?.role === 'admin' ? 'admin' : 'user'
        setAdminSignedIn(role === 'admin')
        setUser((prev) => {
          if (prev && prev.email === su.email && prev.role === role) return prev
          return {
            id: su.id,
            name: su.user_metadata?.name || 'Admin',
            email: su.email,
            role,
            phone: '',
            address: '',
          }
        })
      } else {
        setAdminSignedIn(false)
        setUser((prev) => (prev && (prev.role === 'admin' || prev.role === 'staff') ? null : prev))
      }
    }

    supabase.auth
      .getSession()
      .then(({ data }) => applySession(data.session))
      .catch(() => {})
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) =>
      applySession(session)
    )

    return () => {
      alive = false
      subscription?.subscription?.unsubscribe()
    }
  }, [])

  const firstUsersSave = useRef(true)
  const firstOrdersSave = useRef(true)

  useEffect(() => {
    if (firstUsersSave.current) {
      firstUsersSave.current = false
      return
    }
    saveStore('users', users)
  }, [users])

  useEffect(() => {
    if (firstOrdersSave.current) {
      firstOrdersSave.current = false
      return
    }
    saveStore('orders', orders)
  }, [orders])

  useEffect(() => {
    const reload = (event) => {
      const keys = event?.detail
      if (Array.isArray(keys) && keys.length > 0 && !keys.some((k) => k === 'orders' || k === 'users')) return
      try {
        const savedOrders = localStorage.getItem('shoeshop_orders')
        if (savedOrders) setOrders(JSON.parse(savedOrders))
        const savedUsers = localStorage.getItem('shoeshop_users')
        if (savedUsers) setUsers(JSON.parse(savedUsers))
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('gb:remote', reload)
    return () => window.removeEventListener('gb:remote', reload)
  }, [])

  // The admin panel needs every customer's order, not just the ones placed in
  // this browser. RLS only returns them for an authenticated admin session.
  useEffect(() => {
    if (!supabase || user?.role !== 'admin') return undefined
    let alive = true

    const load = async () => {
      const cloud = await fetchOrders()
      if (!alive || !cloud) return
      setOrders((prev) => {
        const cloudIds = new Set(cloud.map((order) => String(order.id)))
        const localOnly = prev.filter((order) => !cloudIds.has(String(order.id)))
        return [...cloud, ...localOnly].sort(
          (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
        )
      })
    }

    load()

    let channel
    try {
      channel = supabase
        .channel('admin-orders')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load())
        .subscribe()
    } catch {
      channel = null
    }

    return () => {
      alive = false
      try {
        if (channel) supabase.removeChannel(channel)
      } catch {
        /* ignore */
      }
    }
  }, [user?.role])

  const register = (name, phone, password) => {
    const normalizedPhone = normalizePhone(phone)
    if (!isValidBdPhone(normalizedPhone)) {
      toast.error(
        tr(
          'Enter a valid mobile number (01XXXXXXXXX)',
          'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'
        )
      )
      return false
    }
    const existingUser = users.find(
      (u) => u.phone && normalizePhone(u.phone) === normalizedPhone
    )
    if (existingUser) {
      toast.error(
        tr(
          'An account with this mobile number already exists',
          'এই মোবাইল নম্বর দিয়ে অ্যাকাউন্ট আগে থেকেই আছে'
        )
      )
      return false
    }
    const newUser = {
      id: Date.now(),
      name: String(name || '').trim(),
      phone: normalizedPhone,
      email: '',
      password,
      address: '',
      role: 'user',
      createdAt: new Date().toISOString(),
    }
    setUsers([...users, newUser])
    setUser(newUser)
    toast.success(tr('Registration successful', 'রেজিস্ট্রেশন সফল হয়েছে'))
    return true
  }

  const login = async (identifier, password) => {
    const raw = String(identifier || '').trim()
    const isEmail = raw.includes('@')

    // Customers sign in with their mobile number. This path never touches
    // Supabase Auth, so an ordinary account cannot become an admin by logging in.
    if (!isEmail) {
      const normalizedPhone = normalizePhone(raw)
      if (!isValidBdPhone(normalizedPhone)) {
        toast.error(
          tr(
            'Enter a valid mobile number (01XXXXXXXXX)',
            'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'
          )
        )
        return null
      }
      const foundUser = users.find(
        (u) =>
          u.phone &&
          normalizePhone(u.phone) === normalizedPhone &&
          u.password === password
      )
      if (foundUser) {
        setAdminSignedIn(false)
        setUser(foundUser)
        toast.success(tr(`Welcome back, ${foundUser.name.split(' ')[0]}`, `স্বাগতম, ${foundUser.name.split(' ')[0]}`))
        return foundUser
      }
      toast.error(
        tr('Incorrect mobile number or password', 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়')
      )
      return null
    }

    // Email sign-in is only for admin/staff accounts backed by Supabase Auth.
    const normalizedEmail = raw.toLowerCase()

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        })
        if (!error && data?.user) {
          const role = data.user.app_metadata?.role === 'admin' ? 'admin' : 'user'
          const secureUser = {
            id: data.user.id,
            name: data.user.user_metadata?.name || 'Admin',
            email: data.user.email,
            role,
            phone: '',
            address: '',
          }
          setAdminSignedIn(role === 'admin')
          if (role === 'admin') await refreshAdminStore()
          setUser(secureUser)
          toast.success(tr(`Welcome back, ${secureUser.name.split(' ')[0]}`, `স্বাগতম, ${secureUser.name.split(' ')[0]}`))
          return secureUser
        }
      } catch {
        /* fall through to the local admin check below */
      }

      // A local admin/staff record must never be enough to sign in when the
      // backend is connected — that would only produce silent write failures.
      const privileged = users.find(
        (u) =>
          u.email &&
          u.email.toLowerCase() === normalizedEmail &&
          (u.role === 'admin' || u.role === 'staff')
      )
      if (privileged) {
        toast.error(
          tr(
            'This admin account uses the secure password. Please use the Supabase login.',
            'এই অ্যাডমিন অ্যাকাউন্টটি সুরক্ষিত পাসওয়ার্ড ব্যবহার করে। Supabase লগইন ব্যবহার করুন।'
          )
        )
        return null
      }
      toast.error(
        tr(
          'Only admin accounts can sign in with an email address',
          'শুধু অ্যাডমিন অ্যাকাউন্ট ইমেইল দিয়ে সাইন ইন করতে পারে'
        )
      )
      return null
    }

    // Offline/local development without Supabase: allow a local admin only.
    const localAdmin = users.find(
      (u) =>
        u.email &&
        u.email.toLowerCase() === normalizedEmail &&
        u.password === password &&
        (u.role === 'admin' || u.role === 'staff')
    )
    if (localAdmin) {
      setAdminSignedIn(true)
      setUser(localAdmin)
      toast.success(tr(`Welcome back, ${localAdmin.name.split(' ')[0]}`, `স্বাগতম, ${localAdmin.name.split(' ')[0]}`))
      return localAdmin
    }
    toast.error(tr('Incorrect email or password', 'ইমেইল বা পাসওয়ার্ড সঠিক নয়'))
    return null
  }

  const logout = () => {
    if (isSupabaseConfigured && supabase) {
      supabase.auth.signOut().catch(() => {})
    }
    setAdminSignedIn(false)
    setUser(null)
    localStorage.removeItem('shoeshop_user')
    toast.success(tr('Logged out successfully', 'লগআউট হয়েছে'))
  }

  const updateProfile = (updates) => {
    if (!user) return false
    const next = { ...updates }

    if (Object.prototype.hasOwnProperty.call(updates, 'phone')) {
      const normalizedPhone = normalizePhone(updates.phone)
      if (!isValidBdPhone(normalizedPhone)) {
        toast.error(
          tr(
            'Enter a valid mobile number (01XXXXXXXXX)',
            'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'
          )
        )
        return false
      }
      const duplicate = users.find(
        (u) =>
          String(u.id) !== String(user.id) &&
          u.phone &&
          normalizePhone(u.phone) === normalizedPhone
      )
      if (duplicate) {
        toast.error(
          tr(
            'Another account already uses this mobile number',
            'এই মোবাইল নম্বর দিয়ে অন্য একটি অ্যাকাউন্ট আছে'
          )
        )
        return false
      }
      next.phone = normalizedPhone
    }

    const updatedUser = { ...user, ...next }
    setUser(updatedUser)
    setUsers((prev) =>
      prev.map((u) => (String(u.id) === String(user.id) ? { ...u, ...next } : u))
    )
    toast.success(tr('Profile updated', 'প্রোফাইল আপডেট হয়েছে'))
    return true
  }

  const placeOrder = async (orderData) => {
    const newOrder = {
      id: Date.now(),
      ...orderData,
      userId: user?.id,
      userName: orderData.fullName || user?.name,
      userEmail: user?.email || '',
      userPhone: user?.phone || orderData.phone || '',
      status: 'Pending',
      createdAt: new Date().toISOString(),
      statusHistory: [
        { status: 'Pending', date: new Date().toISOString(), note: 'Order received' },
      ],
    }
    // Wait for the cloud copy before telling the customer it worked. If the
    // insert fails the checkout keeps the cart and shows an error, so the admin
    // never misses an order that the customer believes was placed.
    const result = await insertOrder(newOrder)
    if (!result.ok && isSupabaseConfigured) {
      throw new Error(result.error?.message || 'Order could not be saved')
    }
    setOrders((prev) => [newOrder, ...prev])
    // Stock is deducted by the database trigger on order insert (see
    // supabase/stock-on-order.sql), so the browser must not call an RPC here.
    // COD orders that contain only ResellerHub products are forwarded to the
    // supplier in the background. A forwarding failure never blocks checkout;
    // the admin can retry it from Admin → অর্ডার.
    if (result.ok && String(newOrder.paymentMethod || '').toLowerCase() === 'cod') {
      forwardOrderToResellerHub(newOrder)
        .then((data) => {
          if (data?.ok && data.supplierOrder) {
            setOrders((prev) =>
              prev.map((order) =>
                String(order.id) === String(newOrder.id)
                  ? { ...order, supplierOrder: data.supplierOrder }
                  : order
              )
            )
          }
        })
        .catch(() => {})
    }
    toast.success(tr('Order placed successfully', 'অর্ডার সফলভাবে দেওয়া হয়েছে'))
    return newOrder
  }

  const markSupplierOrder = (orderId, supplierOrder) => {
    const current = orders.find((order) => String(order.id) === String(orderId))
    if (!current) return
    const updated = { ...current, supplierOrder }
    setOrders((prev) =>
      prev.map((order) => (String(order.id) === String(orderId) ? updated : order))
    )
    pushOrderUpdate(updated).catch(() => {})
  }

  const updateOrderStatus = (orderId, newStatus) => {
    const current = orders.find((order) => String(order.id) === String(orderId))
    if (!current) return
    const statusNotes = {
      Pending: 'Order received',
      Confirmed: 'Order confirmed',
      Packed: 'Packed',
      Shipped: 'Shipped',
      'Out for Delivery': 'Out for delivery',
      Delivered: 'Delivered',
      Cancelled: 'Order cancelled',
    }
    const updated = {
      ...current,
      status: newStatus,
      statusHistory: [
        ...(current.statusHistory || []),
        { status: newStatus, date: new Date().toISOString(), note: statusNotes[newStatus] },
      ],
    }
    setOrders(orders.map((order) => (String(order.id) === String(orderId) ? updated : order)))
    pushOrderUpdate(updated).catch(() => {})
    toast.success(tr('Order status updated', 'অর্ডার স্ট্যাটাস আপডেট হয়েছে'))
  }

  const cancelOrder = (orderId) => {
    const order = orders.find((o) => String(o.id) === String(orderId))
    if (!order) return false
    if (['Shipped', 'Out for Delivery', 'Delivered'].includes(order.status)) {
      toast.error(tr('This order can no longer be cancelled', 'এই অর্ডারটি আর বাতিল করা যাবে না'))
      return false
    }
    const cancelled = {
      ...order,
      status: 'Cancelled',
      statusHistory: [
        ...(order.statusHistory || []),
        { status: 'Cancelled', date: new Date().toISOString(), note: 'Order cancelled' },
      ],
    }
    setOrders(orders.map((o) => (String(o.id) === String(orderId) ? cancelled : o)))
    // A signed-in admin updates the row directly; customers use the id + phone
    // RPC so the cloud copy (and the admin panel) changes too.
    if (user?.role === 'admin') {
      pushOrderUpdate(cancelled).catch(() => {})
    } else if (cancelled.shippingAddress?.phone) {
      cancelOrderRemote(cancelled.id, cancelled.shippingAddress.phone).catch(() => {})
    }
    toast.success(tr('Order cancelled', 'অর্ডার বাতিল করা হয়েছে'))
    return true
  }

  // Guest cancellation for orders that only exist in the cloud (placed on
  // another device). Requires the phone number used at checkout.
  const cancelOrderByPhone = async (orderId, phone) => {
    const result = await cancelOrderRemote(orderId, phone)
    if (result === 'cancelled') {
      setOrders((prev) =>
        prev.map((o) =>
          String(o.id) === String(orderId) ? { ...o, status: 'Cancelled' } : o
        )
      )
      toast.success(tr('Order cancelled', 'অর্ডার বাতিল করা হয়েছে'))
      return true
    }
    if (result === 'locked') toast.error(tr('This order can no longer be cancelled', 'এই অর্ডারটি আর বাতিল করা যাবে না'))
    return false
  }

  // Pulls the latest status for orders saved on this device (customers have no
  // Supabase login, so the id + phone RPC is the only way to read them back).
  const refreshOrders = async () => {
    const candidates = orders.filter((order) => order?.shippingAddress?.phone)
    if (candidates.length === 0) return
    const results = await Promise.all(
      candidates.map((order) => trackOrderRemote(order.id, order.shippingAddress.phone))
    )
    const updates = new Map()
    results.forEach(({ order }) => {
      if (order) updates.set(String(order.id), order)
    })
    if (updates.size === 0) return
    setOrders((prev) =>
      prev.map((order) =>
        updates.has(String(order.id)) ? { ...order, ...updates.get(String(order.id)) } : order
      )
    )
  }

  // Admin-only hard delete. Deleting the cloud row fires the database trigger
  // that returns the stock of not-yet-shipped orders, so removing a test order
  // never leaves the inventory short.
  // Admin edit of an order's money/notes: a manual discount (with an optional
  // reason) and an admin note that is printed on the delivery invoice. The
  // order total is recalculated from subtotal − discount + delivery charge so
  // the customer-facing pages and the invoice always agree.
  const updateOrderDetails = (orderId, patch = {}) => {
    const current = orders.find((order) => String(order.id) === String(orderId))
    if (!current) return null
    const updated = { ...current, ...patch }
    setOrders((prev) =>
      prev.map((order) => (String(order.id) === String(orderId) ? updated : order))
    )
    pushOrderUpdate(updated).catch(() => {})
    return updated
  }

  const deleteOrder = async (orderId) => {
    if (user?.role !== 'admin') {
      toast.error(tr('Only an admin can delete an order', 'শুধু অ্যাডমিন অর্ডার মুছতে পারেন'))
      return false
    }
    const order = orders.find((o) => String(o.id) === String(orderId))
    if (!order) return false
    setOrders((prev) => prev.filter((o) => String(o.id) !== String(orderId)))
    const ok = await deleteOrderRemote(order.id)
    if (ok) {
      toast.success(tr('Order deleted', 'অর্ডার মুছে ফেলা হয়েছে'))
      return true
    }
    // Put the row back so the panel never lies about what still exists.
    setOrders((prev) => [order, ...prev])
    toast.error(tr('Could not delete the order', 'অর্ডার মোছা যায়নি'))
    return false
  }

  const getUserOrders = () => {
    if (!user) return []
    return orders.filter((order) => String(order.userId) === String(user.id))
  }

  const getOrderById = (orderId) =>
    orders.find((order) => String(order.id) === String(orderId))

  return (
    <AuthContext.Provider
      value={{
        user,
        users,
        orders,
        register,
        login,
        logout,
        updateProfile,
        placeOrder,
        markSupplierOrder,
        updateOrderStatus,
        updateOrderDetails,
        cancelOrder,
        cancelOrderByPhone,
        deleteOrder,
        refreshOrders,
        getUserOrders,
        getOrderById,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
