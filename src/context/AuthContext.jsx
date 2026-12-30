import { createContext, useContext, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { adminStoreStatus, pullStoreWithStatus, saveStore, setAdminSignedIn } from '../services/store'
import { useLanguage } from '../i18n/LanguageContext'
import { normalizePhone, isValidBdPhone } from '../utils/phone'
import { getSupabase, isSupabaseConfigured } from '../lib/supabase'
import {
  cancelOrderRemote,
  cancelReturnRemote,
  deleteOrderRemote,
  fetchOrders,
  insertOrder,
  notifyOrderConfirmCall,
  notifyOrderOnWhatsApp,
  notifyReturnOnWhatsApp,
  pushOrderUpdate,
  requestReturnRemote,
  trackOrderRemote,
} from '../services/commerce'
import { applyReturnPatch, buildReturnRecord, isWithinReturnWindow } from '../utils/returns'
import { forwardOrderToResellerHub } from '../services/resellerhub'
import { markAdminDevice } from '../services/traffic'
import {
  registerCustomer,
  loginCustomer,
  updateCustomerProfile,
  serverAccountsAvailable,
} from '../services/customerAuth'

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
    if (!isSupabaseConfigured) {
      setAdminSignedIn(true)
      return undefined
    }
    let alive = true
    let subscription = null

    const applySession = (session) => {
      if (!alive) return
      const su = session?.user
      if (su) {
        const role = su.app_metadata?.role === 'admin' ? 'admin' : 'user'
        setAdminSignedIn(role === 'admin')
        if (role === 'admin') markAdminDevice()
        setUser((prev) => {
          if (prev && prev.email === su.email && prev.role === role) return prev
          return {
            id: su.id,
            name: su.user_metadata?.name || 'Admin',
            email: su.email,
            role,
            phone: '',
            address: '',
            photo:
              su.user_metadata?.avatar_url ||
              su.user_metadata?.picture ||
              su.user_metadata?.photo ||
              '',
          }
        })
      } else {
        setAdminSignedIn(false)
        setUser((prev) => (prev && (prev.role === 'admin' || prev.role === 'staff') ? null : prev))
      }
    }

    getSupabase()
      .then((supabase) => {
        if (!supabase || !alive) return
        supabase.auth
          .getSession()
          .then(({ data }) => applySession(data.session))
          .catch(() => {})
        const { data } = supabase.auth.onAuthStateChange((_event, session) =>
          applySession(session)
        )
        subscription = data?.subscription || null
        if (!alive) {
          subscription?.unsubscribe()
          subscription = null
        }
      })
      .catch(() => {})

    return () => {
      alive = false
      subscription?.unsubscribe()
      subscription = null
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
    if (!isSupabaseConfigured || user?.role !== 'admin') return undefined
    let alive = true
    let channel = null
    let client = null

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

    getSupabase()
      .then((supabase) => {
        if (!supabase || !alive) return
        client = supabase
        try {
          channel = supabase
            .channel('admin-orders')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load())
            .subscribe()
        } catch {
          channel = null
        }
      })
      .catch(() => {})

    return () => {
      alive = false
      try {
        if (channel && client) client.removeChannel(channel)
      } catch {
        /* ignore */
      }
    }
  }, [user?.role])

  // Customer accounts live in Supabase (hashed passwords); the browser only
  // keeps a password-free mirror in shoeshop_users for offline/admin views.
  const customerToUser = (customer) => ({
    id: customer.id,
    legacyId: customer.legacyId || null,
    name: customer.name || '',
    phone: customer.phone || '',
    email: customer.email || '',
    address: customer.address || '',
    role: 'user',
    // Marks rows that live in Supabase so profile edits are never written only
    // to the local browser mirror.
    authSource: 'server',
    createdAt: customer.createdAt || new Date().toISOString(),
  })

  const isServerCustomer = (account) =>
    Boolean(
      account &&
        account.role === 'user' &&
        (account.authSource === 'server' ||
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            String(account.id || '')
          ))
    )

  const mirrorCustomer = (nextUser, previousPhone = null) => {
    if (!nextUser || nextUser.role !== 'user') return
    const phone = normalizePhone(nextUser.phone)
    const prevPhone = previousPhone ? normalizePhone(previousPhone) : null
    const mirror = {
      id: nextUser.id,
      legacyId: nextUser.legacyId || null,
      name: nextUser.name,
      phone: nextUser.phone,
      email: nextUser.email || '',
      address: nextUser.address || '',
      role: 'user',
      createdAt: nextUser.createdAt || new Date().toISOString(),
    }
    // No password is kept for server accounts: sign-in always goes through
    // customer_login so a stolen localStorage copy never reveals the password.
    setUsers((prev) => {
      const base =
        prevPhone && prevPhone !== phone
          ? prev.filter(
              (u) => !(u && u.phone && normalizePhone(u.phone) === prevPhone && u.role !== 'admin')
            )
          : prev
      const exists = base.some((u) => u && u.phone && normalizePhone(u.phone) === phone)
      return exists
        ? base.map((u) => (u && u.phone && normalizePhone(u.phone) === phone ? { ...mirror } : u))
        : [...base, mirror]
    })
  }

  const customerGreeting = (name) =>
    tr(
      `Welcome back, ${String(name || '').split(' ')[0]}`,
      `স্বাগতম, ${String(name || '').split(' ')[0]}`
    )

  const register = async (name, phone, password, email = '') => {
    const normalizedPhone = normalizePhone(phone)
    const cleanName = String(name || '').trim()
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!isValidBdPhone(normalizedPhone)) {
      toast.error(
        tr(
          'Enter a valid mobile number (01XXXXXXXXX)',
          'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'
        )
      )
      return false
    }
    if (!cleanName) {
      toast.error(tr('Enter your full name', 'আপনার পূর্ণ নাম দিন'))
      return false
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      toast.error(tr('Enter a valid email address', 'সঠিক ইমেইল ঠিকানা দিন'))
      return false
    }
    if (String(password || '').length < 6) {
      toast.error(tr('Password must be at least 6 characters', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে'))
      return false
    }

    if (serverAccountsAvailable()) {
      const result = await registerCustomer({
        name: cleanName,
        phone: normalizedPhone,
        email: cleanEmail,
        password,
      })
      if (result.ok) {
        const newUser = customerToUser(result.customer)
        setAdminSignedIn(false)
        mirrorCustomer(newUser)
        setUser(newUser)
        toast.success(tr('Registration successful', 'রেজিস্ট্রেশন সফল হয়েছে'))
        return newUser
      }
      if (result.code === 'phone_taken') {
        toast.error(
          tr(
            'An account with this mobile number already exists',
            'এই মোবাইল নম্বর দিয়ে অ্যাকাউন্ট আগে থেকেই আছে'
          )
        )
        return false
      }
      if (result.code === 'email_taken') {
        toast.error(
          tr(
            'Another account already uses this email',
            'এই ইমেইল দিয়ে অন্য একটি অ্যাকাউন্ট আছে'
          )
        )
        return false
      }
      if (result.code === 'invalid_email') {
        toast.error(tr('Enter a valid email address', 'সঠিক ইমেইল ঠিকানা দিন'))
        return false
      }
      if (result.code !== 'rpc_missing' && result.code !== 'not_configured' && result.code !== 'network_error') {
        toast.error(tr('Registration failed. Please try again.', 'রেজিস্ট্রেশন ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'))
        return false
      }
      // Server accounts are not reachable yet (setup SQL not applied / offline):
      // fall through to the local account list.
    }

    const existingUser = users.find(
      (u) => u && u.phone && normalizePhone(u.phone) === normalizedPhone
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
      name: cleanName,
      phone: normalizedPhone,
      email: cleanEmail,
      password,
      address: '',
      role: 'user',
      createdAt: new Date().toISOString(),
    }
    setUsers([...users, newUser])
    setUser(newUser)
    toast.success(tr('Registration successful', 'রেজিস্ট্রেশন সফল হয়েছে'))
    return newUser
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

      const finishCustomerLogin = (account) => {
        setAdminSignedIn(false)
        setUser(account)
        toast.success(customerGreeting(account.name))
        return account
      }

      const legacyMatch = () =>
        users.find(
          (u) =>
            u &&
            u.phone &&
            normalizePhone(u.phone) === normalizedPhone &&
            u.password === password &&
            u.role !== 'admin' &&
            u.role !== 'staff'
        )

      if (serverAccountsAvailable()) {
        const result = await loginCustomer(normalizedPhone, password)
        if (result.ok) {
          const signedIn = customerToUser(result.customer)
          mirrorCustomer(signedIn)
          return finishCustomerLogin(signedIn)
        }

        if (result.code === 'rpc_missing' || result.code === 'not_configured' || result.code === 'network_error') {
          // Setup SQL not applied yet or the network is down: keep the local
          // account list working so nobody is locked out.
          const localUser = legacyMatch()
          if (localUser) return finishCustomerLogin(localUser)
          toast.error(
            tr('Incorrect mobile number or password', 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়')
          )
          return null
        }

        // The server said the password is wrong. A customer who registered
        // before server accounts existed still has a local record: move that
        // account to Supabase now (keeping the same account details).
        const legacy = legacyMatch()
        if (legacy) {
          const migrated = await registerCustomer({
            name: legacy.name,
            phone: normalizedPhone,
            email: legacy.email || '',
            password,
            legacyId: legacy.id,
          })
          if (migrated.ok) {
            let customer = migrated.customer
            // Keep the saved delivery address from the old local profile.
            if (String(legacy.address || '').trim()) {
              const withAddress = await updateCustomerProfile({
                phone: normalizedPhone,
                password,
                name: legacy.name,
                newPhone: normalizedPhone,
                email: legacy.email || '',
                address: String(legacy.address).trim(),
              })
              if (withAddress.ok && withAddress.customer) customer = withAddress.customer
            }
            const signedIn = customerToUser(customer)
            mirrorCustomer(signedIn)
            return finishCustomerLogin(signedIn)
          }
          if (migrated.code === 'rpc_missing' || migrated.code === 'not_configured' || migrated.code === 'network_error') {
            return finishCustomerLogin(legacy)
          }
        }

        toast.error(
          tr('Incorrect mobile number or password', 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়')
        )
        return null
      }

      // No Supabase configured (offline/local development): local account list.
      const foundUser = legacyMatch()
      if (foundUser) return finishCustomerLogin(foundUser)
      toast.error(
        tr('Incorrect mobile number or password', 'মোবাইল নম্বর বা পাসওয়ার্ড সঠিক নয়')
      )
      return null
    }

    // Email sign-in is only for admin/staff accounts backed by Supabase Auth.
    const normalizedEmail = raw.toLowerCase()

    if (isSupabaseConfigured) {
      try {
        const supabase = await getSupabase()
        if (supabase) {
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
              photo:
                data.user.user_metadata?.avatar_url ||
                data.user.user_metadata?.picture ||
                data.user.user_metadata?.photo ||
                '',
            }
            setAdminSignedIn(role === 'admin')
            if (role === 'admin') markAdminDevice()
            if (role === 'admin') await refreshAdminStore()
            setUser(secureUser)
            toast.success(tr(`Welcome back, ${secureUser.name.split(' ')[0]}`, `স্বাগতম, ${secureUser.name.split(' ')[0]}`))
            return secureUser
          }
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
      markAdminDevice()
      setUser(localAdmin)
      toast.success(tr(`Welcome back, ${localAdmin.name.split(' ')[0]}`, `স্বাগতম, ${localAdmin.name.split(' ')[0]}`))
      return localAdmin
    }
    toast.error(tr('Incorrect email or password', 'ইমেইল বা পাসওয়ার্ড সঠিক নয়'))
    return null
  }

  const logout = () => {
    if (isSupabaseConfigured) {
      getSupabase()
        .then((supabase) => supabase?.auth.signOut())
        .catch(() => {})
    }
    setAdminSignedIn(false)
    setUser(null)
    localStorage.removeItem('shoeshop_user')
    toast.success(tr('Logged out successfully', 'লগআউট হয়েছে'))
  }

  const updateProfile = async (updates) => {
    if (!user) return false
    const next = { ...updates }
    const currentPassword = String(next.password || '')
    delete next.password

    let normalizedPhone = user.phone
    if (Object.prototype.hasOwnProperty.call(updates, 'phone')) {
      normalizedPhone = normalizePhone(updates.phone)
      if (!isValidBdPhone(normalizedPhone)) {
        toast.error(
          tr(
            'Enter a valid mobile number (01XXXXXXXXX)',
            'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'
          )
        )
        return false
      }
    }

    const email = Object.prototype.hasOwnProperty.call(updates, 'email')
      ? String(updates.email || '').trim().toLowerCase()
      : user.email || ''
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast.error(tr('Enter a valid email address', 'সঠিক ইমেইল ঠিকানা দিন'))
      return false
    }
    const name = Object.prototype.hasOwnProperty.call(updates, 'name')
      ? String(updates.name || '').trim()
      : user.name
    const address = Object.prototype.hasOwnProperty.call(updates, 'address')
      ? String(updates.address || '')
      : user.address || ''

    if (serverAccountsAvailable() && isServerCustomer(user)) {
      if (!currentPassword) {
        toast.error(
          tr(
            'Enter your current password to save changes',
            'পরিবর্তন সেভ করতে বর্তমান পাসওয়ার্ড দিন'
          )
        )
        return false
      }
      const result = await updateCustomerProfile({
        phone: user.phone,
        password: currentPassword,
        name,
        newPhone: normalizedPhone,
        email,
        address,
      })
      if (result.ok) {
        const updatedUser = customerToUser(result.customer)
        mirrorCustomer(updatedUser, user.phone)
        setUser(updatedUser)
        toast.success(tr('Profile updated', 'প্রোফাইল আপডেট হয়েছে'))
        return true
      }
      if (result.code === 'invalid_password') {
        toast.error(tr('Current password is incorrect', 'বর্তমান পাসওয়ার্ড সঠিক নয়'))
        return false
      }
      if (result.code === 'phone_taken') {
        toast.error(
          tr(
            'Another account already uses this mobile number',
            'এই মোবাইল নম্বর দিয়ে অন্য একটি অ্যাকাউন্ট আছে'
          )
        )
        return false
      }
      if (result.code === 'email_taken') {
        toast.error(
          tr('Another account already uses this email', 'এই ইমেইল দিয়ে অন্য একটি অ্যাকাউন্ট আছে')
        )
        return false
      }
      if (result.code === 'invalid_email') {
        toast.error(tr('Enter a valid email address', 'সঠিক ইমেইল ঠিকানা দিন'))
        return false
      }
      if (result.code === 'invalid_phone') {
        toast.error(
          tr('Enter a valid mobile number (01XXXXXXXXX)', 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)')
        )
        return false
      }
      if (result.code === 'rpc_missing' || result.code === 'not_configured') {
        toast.error(
          tr(
            'Profile saving is not available on the server yet. Please try again later.',
            'প্রোফাইল সেভ করার সার্ভিস এখনো চালু হয়নি — একটু পরে আবার চেষ্টা করুন।'
          )
        )
        return false
      }
      // Never report success for a server account unless the database really
      // saved the change; otherwise the old details come back on next login.
      toast.error(
        tr(
          'Could not save your profile to the server. Check your connection and try again.',
          'প্রোফাইল সার্ভারে সেভ করা যায়নি। ইন্টারনেট কানেকশন দেখে আবার চেষ্টা করুন।'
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

    const updatedUser = { ...user, ...next, name, phone: normalizedPhone, email, address }
    setUser(updatedUser)
    setUsers((prev) =>
      prev.map((u) =>
        String(u.id) === String(user.id)
          ? { ...u, ...next, name, phone: normalizedPhone, email, address }
          : u
      )
    )
    toast.success(tr('Profile updated', 'প্রোফাইল আপডেট হয়েছে'))
    return true
  }

  // Admin account details live in Supabase Auth metadata; keep the local user
  // object in sync so the sidebar updates immediately without a re-login.
  const updateAdminProfile = async ({ name, photo } = {}) => {
    if (!user) return false
    const cleanName = String(name ?? user.name ?? '').trim()
    if (!cleanName) {
      toast.error(tr('Enter your name', 'আপনার নাম দিন'))
      return false
    }
    const cleanPhoto = String(photo ?? '').trim()

    if (!isSupabaseConfigured) {
      setUser((prev) => ({
        ...(prev || {}),
        name: cleanName,
        photo: cleanPhoto,
        avatar: cleanPhoto,
      }))
      toast.success(tr('Admin profile updated', 'অ্যাডমিন প্রোফাইল আপডেট হয়েছে'))
      return true
    }

    try {
      const supabase = await getSupabase()
      if (!supabase) {
        toast.error(
          tr('Could not connect to the server. Please try again.', 'সার্ভারে সংযোগ করা যায়নি। আবার চেষ্টা করুন।')
        )
        return false
      }
      const { data, error } = await supabase.auth.updateUser({
        data: { name: cleanName, avatar_url: cleanPhoto },
      })
      if (error) {
        toast.error(
          tr(
            'Could not update the admin profile. Please try again.',
            'অ্যাডমিন প্রোফাইল আপডেট করা যায়নি। আবার চেষ্টা করুন।'
          )
        )
        return false
      }
      const meta = data?.user?.user_metadata || {}
      const nextName = meta.name || cleanName
      const nextPhoto = meta.avatar_url || cleanPhoto
      setUser((prev) => ({
        ...(prev || {}),
        name: nextName,
        photo: nextPhoto,
        avatar: nextPhoto,
      }))
      toast.success(tr('Admin profile updated', 'অ্যাডমিন প্রোফাইল আপডেট হয়েছে'))
      return true
    } catch {
      toast.error(
        tr(
          'Could not update the admin profile. Please try again.',
          'অ্যাডমিন প্রোফাইল আপডেট করা যায়নি। আবার চেষ্টা করুন।'
        )
      )
      return false
    }
  }

  const changeAdminPassword = async ({ currentPassword, newPassword } = {}) => {
    if (!user) return false
    if (!isSupabaseConfigured) {
      toast.error(
        tr(
          'Password change needs the cloud connection.',
          'পাসওয়ার্ড বদলাতে ক্লাউড সংযোগ দরকার।'
        )
      )
      return false
    }
    const current = String(currentPassword || '')
    const next = String(newPassword || '')
    if (!current) {
      toast.error(tr('Enter your current password', 'বর্তমান পাসওয়ার্ড দিন'))
      return false
    }
    if (next.length < 6) {
      toast.error(
        tr('Password must be at least 6 characters', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে')
      )
      return false
    }
    try {
      const supabase = await getSupabase()
      if (!supabase || !user.email) {
        toast.error(
          tr('Could not connect to the server. Please try again.', 'সার্ভারে সংযোগ করা যায়নি। আবার চেষ্টা করুন।')
        )
        return false
      }
      // Confirm the current password before replacing it, so someone who walks
      // up to an unlocked admin screen cannot lock the owner out.
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: current,
      })
      if (verifyError) {
        toast.error(tr('Current password is incorrect', 'বর্তমান পাসওয়ার্ড সঠিক নয়'))
        return false
      }
      const { error } = await supabase.auth.updateUser({ password: next })
      if (error) {
        toast.error(
          tr('Could not change the password. Please try again.', 'পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন।')
        )
        return false
      }
      toast.success(tr('Password updated', 'পাসওয়ার্ড আপডেট হয়েছে'))
      return true
    } catch {
      toast.error(
        tr('Could not change the password. Please try again.', 'পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন।')
      )
      return false
    }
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
    if (result.ok) {
      notifyOrderOnWhatsApp(newOrder)
      notifyOrderConfirmCall(newOrder)
    }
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

  /* ------------------------------------------------ returns & exchanges */

  const returnErrorText = (code) => {
    const messages = {
      not_found: tr('Order not found', 'অর্ডার পাওয়া যায়নি'),
      not_delivered: tr('Returns are available after delivery', 'ডেলিভারির পরেই রিটার্ন করা যায়'),
      window_expired: tr(
        'The 7-day return window has passed',
        '৭ দিনের রিটার্ন সময়সীমা পার হয়ে গেছে'
      ),
      invalid_items: tr(
        'Check the selected items and quantities',
        'নির্বাচিত পণ্য ও পরিমাণ ঠিকভাবে দেখুন'
      ),
      exchange_note_required: tr(
        'Write which item you want in exchange',
        'এক্সচেঞ্জে কোন পণ্য চান সেটি লিখুন'
      ),
      locked: tr(
        'This request can no longer be changed',
        'এই অনুরোধটি আর পরিবর্তন করা যাবে না'
      ),
      unavailable: tr('Request service is unavailable', 'অনুরোধ সার্ভিস এখন পাওয়া যাচ্ছে না'),
      failed: tr('Could not submit the request. Please try again.', 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।'),
    }
    return messages[code] || messages.failed
  }

  const applyOrderLocally = (order) => {
    if (!order?.id) return
    setOrders((prev) => {
      const exists = prev.some((entry) => String(entry.id) === String(order.id))
      return exists
        ? prev.map((entry) => (String(entry.id) === String(order.id) ? order : entry))
        : [order, ...prev]
    })
  }

  // Customer return/exchange request. Uses the id + phone RPC so guests on the
  // Track page can submit too; falls back to a local record when Supabase is
  // not configured. `options.phone` lets the Track page pass the verified phone
  // for an order that is not in this browser's local order list.
  const requestReturn = async (orderId, payload, options = {}) => {
    const current =
      orders.find((order) => String(order.id) === String(orderId)) || options.order || null
    const phone = String(
      options.phone ||
        current?.shippingAddress?.phone ||
        current?.phone ||
        current?.userPhone ||
        ''
    ).trim()
    const useCloud = isSupabaseConfigured && Boolean(phone) && Boolean(orderId)

    if (!useCloud) {
      if (!current) {
        toast.error(returnErrorText('not_found'))
        return { ok: false, code: 'not_found' }
      }
      if (current.status !== 'Delivered') {
        toast.error(returnErrorText('not_delivered'))
        return { ok: false, code: 'not_delivered' }
      }
      if (!isWithinReturnWindow(current)) {
        toast.error(returnErrorText('window_expired'))
        return { ok: false, code: 'window_expired' }
      }
      const record = buildReturnRecord(current, payload, { status: 'Requested' })
      if (!record) {
        toast.error(returnErrorText('invalid_items'))
        return { ok: false, code: 'invalid_items' }
      }
      const updated = { ...current, returns: [...(current.returns || []), record] }
      applyOrderLocally(updated)
      pushOrderUpdate(updated).catch(() => {})
      toast.success(tr('Request submitted', 'অনুরোধ পাঠানো হয়েছে'))
      return { ok: true, order: updated, returnId: record.id }
    }

    const result = await requestReturnRemote(orderId, phone, payload)
    if (!result.ok) {
      toast.error(returnErrorText(result.code))
      return result
    }

    const tracked = await trackOrderRemote(orderId, phone)
    let fresh = tracked?.order || null
    if (!fresh && current && result.return) {
      fresh = { ...current, returns: [...(current.returns || []), result.return] }
    }
    if (fresh) applyOrderLocally(fresh)
    notifyReturnOnWhatsApp(fresh || { id: orderId }, result.returnId, phone)
    toast.success(
      payload?.type === 'exchange'
        ? tr('Exchange request submitted', 'এক্সচেঞ্জ অনুরোধ পাঠানো হয়েছে')
        : tr('Return request submitted', 'রিটার্ন অনুরোধ পাঠানো হয়েছে')
    )
    return { ok: true, order: fresh, returnId: result.returnId }
  }

  // Cancels a return/exchange request. Customers may only cancel while it is
  // still `Requested` (enforced by the RPC); admins can cancel any open request.
  const cancelReturnRequest = async (orderId, returnId, options = {}) => {
    const current =
      orders.find((order) => String(order.id) === String(orderId)) || options.order || null
    const phone = String(
      options.phone ||
        current?.shippingAddress?.phone ||
        current?.phone ||
        current?.userPhone ||
        ''
    ).trim()

    if ((user?.role === 'admin' || user?.role === 'staff') && current) {
      const updated = applyReturnPatch(
        current,
        returnId,
        { status: 'Cancelled' },
        'Cancelled by admin'
      )
      applyOrderLocally(updated)
      pushOrderUpdate(updated).catch(() => {})
      toast.success(tr('Request cancelled', 'অনুরোধ বাতিল করা হয়েছে'))
      return { ok: true, order: updated }
    }

    if (isSupabaseConfigured && phone) {
      const result = await cancelReturnRemote(orderId, phone, returnId)
      if (!result.ok) {
        toast.error(returnErrorText(result.code))
        return result
      }
      const tracked = await trackOrderRemote(orderId, phone)
      let fresh = tracked?.order || null
      if (!fresh && current) {
        fresh = applyReturnPatch(
          current,
          returnId,
          { status: 'Cancelled' },
          'Cancelled by customer'
        )
      }
      if (fresh) applyOrderLocally(fresh)
      toast.success(tr('Request cancelled', 'অনুরোধ বাতিল করা হয়েছে'))
      return { ok: true, order: fresh }
    }

    if (!current) {
      toast.error(returnErrorText('not_found'))
      return { ok: false, code: 'not_found' }
    }
    const updated = applyReturnPatch(
      current,
      returnId,
      { status: 'Cancelled' },
      'Cancelled by customer'
    )
    applyOrderLocally(updated)
    pushOrderUpdate(updated).catch(() => {})
    toast.success(tr('Request cancelled', 'অনুরোধ বাতিল করা হয়েছে'))
    return { ok: true, order: updated }
  }

  // Admin-only: moves a return request forward (approve / receive / complete /
  // reject). The stock trigger reacts to `inspection: 'passed'` automatically.
  const updateReturn = (orderId, returnId, patch = {}, note = '') => {
    const current = orders.find((order) => String(order.id) === String(orderId))
    if (!current) return null
    const updated = applyReturnPatch(current, returnId, patch, note)
    applyOrderLocally(updated)
    pushOrderUpdate(updated).catch(() => {})
    return updated
  }

  // Admin-only: records a return/exchange agreed over phone or WhatsApp, even
  // after the 7-day window. It starts as Approved so the admin can continue the
  // normal receive -> inspect -> refund steps.
  const createManualReturn = (orderId, payload = {}) => {
    const current = orders.find((order) => String(order.id) === String(orderId))
    if (!current) return null
    const record = buildReturnRecord(current, payload, {
      status: 'Approved',
      note: payload.note || 'Manual entry (phone / WhatsApp)',
    })
    if (!record) {
      toast.error(returnErrorText('invalid_items'))
      return null
    }
    const updated = { ...current, returns: [...(current.returns || []), record] }
    applyOrderLocally(updated)
    pushOrderUpdate(updated).catch(() => {})
    toast.success(tr('Manual return added', 'ম্যানুয়াল রিটার্ন যোগ হয়েছে'))
    return updated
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
    // Older orders saved on this device carry the pre-migration local id, so
    // match the server id and the legacy id of the same account.
    const ids = new Set(
      [user.id, user.legacyId].filter((v) => v !== null && v !== undefined).map(String)
    )
    return orders.filter((order) => ids.has(String(order.userId)))
  }

  // Review eligibility: any order except a cancelled one counts as a purchase.
  const hasPurchasedProduct = (productId) => {
    if (!user || productId === null || productId === undefined) return false
    const target = String(productId)
    return getUserOrders().some(
      (order) =>
        String(order?.status || '').toLowerCase() !== 'cancelled' &&
        (order.items || []).some(
          (item) =>
            String(item?.id) === target ||
            (item?.productId !== null &&
              item?.productId !== undefined &&
              String(item.productId) === target)
        )
    )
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
        updateAdminProfile,
        changeAdminPassword,
        placeOrder,
        markSupplierOrder,
        updateOrderStatus,
        updateOrderDetails,
        cancelOrder,
        cancelOrderByPhone,
        requestReturn,
        cancelReturnRequest,
        updateReturn,
        createManualReturn,
        deleteOrder,
        refreshOrders,
        getUserOrders,
        hasPurchasedProduct,
        getOrderById,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
