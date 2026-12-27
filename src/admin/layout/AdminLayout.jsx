import { useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate, Link, useLocation } from 'react-router-dom'
import { LayoutDashboard, Package, ShoppingBag, Users, LogOut, Star, FolderTree, Truck, Megaphone, CreditCard, Calculator, BarChart3, UserCog, FileText, Layout, File, Globe, Cloud, CloudOff, Search, X, MessageSquare, Languages, Save, Zap, Activity, Menu, CalendarClock, Bell } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useProducts } from '../../context/ProductsContext'
import { useSettings } from '../../context/SettingsContext'
import { forwardOrderToResellerHub, resellerHubAutoSyncDue, runResellerHubAutoSync } from '../../services/resellerhub'
import { adminStoreStatus, commitAllStaged, pullStoreWithStatus } from '../../services/store'
import { isSupabaseConfigured } from '../../lib/supabase'
import { AdminLanguageProvider, useAdminLang } from '../i18n/AdminLanguage'
import { useStagedChanges } from '../../components/admin/AdminSaveBar'
import SafeImage from '../../components/SafeImage'
import toast from 'react-hot-toast'

// The sidebar follows the order an online shop is actually run:
// overview → sales → catalog → marketing → website → accounts → settings.
// Each page lives in exactly one group, and nothing sits in a catch-all
// "Configuration" bucket (finance, analytics and settings were mixed there).
const menuGroups = [
  {
    key: 'overview',
    label: '',
    en: '',
    hideLabel: true,
    items: [
      { path: '/admin', icon: LayoutDashboard, label: 'ড্যাশবোর্ড', en: 'Dashboard', exact: true, keywords: 'dashboard overview home stats' },
    ],
  },
  {
    key: 'sales',
    label: 'বিক্রয়',
    en: 'Sales',
    items: [
      { path: '/admin/orders', icon: ShoppingBag, label: 'অর্ডার', en: 'Orders', keywords: 'order sales invoice' },
      { path: '/admin/users', icon: Users, label: 'কাস্টমার', en: 'Customers', keywords: 'customer user buyer' },
    ],
  },
  {
    key: 'catalog',
    label: 'ক্যাটালগ',
    en: 'Catalog',
    items: [
      { path: '/admin/products', icon: Package, label: 'পণ্য', en: 'Products', keywords: 'product item stock price' },
      { path: '/admin/categories', icon: FolderTree, label: 'ক্যাটাগরি', en: 'Categories', keywords: 'category subcategory' },
      { path: '/admin/brands', icon: Star, label: 'ব্র্যান্ড', en: 'Brands', keywords: 'brand logo' },
      { path: '/admin/reviews', icon: MessageSquare, label: 'রিভিউ', en: 'Reviews', keywords: 'review rating comment' },
    ],
  },
  {
    key: 'marketing',
    label: 'মার্কেটিং',
    en: 'Marketing',
    items: [
      { path: '/admin/marketing', icon: Megaphone, label: 'মার্কেটিং', en: 'Marketing', keywords: 'coupon discount promo offer subscriber marketing' },
      { path: '/admin/flash-sale', icon: Zap, label: 'ফ্ল্যাশ সেল', en: 'Flash Sale', keywords: 'flash sale timer countdown campaign marketing' },
      { path: '/admin/social', icon: CalendarClock, label: 'ফেসবুক পেজ', en: 'Facebook Page', keywords: 'facebook social page post schedule auto posting marketing' },
    ],
  },
  {
    key: 'website',
    label: 'ওয়েবসাইট',
    en: 'Website',
    items: [
      { path: '/admin/home-layout', icon: Layout, label: 'হোম লেআউট', en: 'Home Layout', keywords: 'home layout section' },
      { path: '/admin/pages', icon: File, label: 'পেজ', en: 'Pages', keywords: 'page content about' },
      { path: '/admin/site-content', icon: FileText, label: 'সাইট কনটেন্ট', en: 'Site Content', keywords: 'content banner logo footer seo' },
    ],
  },
  {
    key: 'reports',
    label: 'হিসাব ও রিপোর্ট',
    en: 'Accounts & Reports',
    items: [
      { path: '/admin/accounts', icon: Calculator, label: 'হিসাব', en: 'Accounts', keywords: 'accounts expense income profit' },
      { path: '/admin/reports', icon: BarChart3, label: 'রিপোর্ট', en: 'Reports', keywords: 'reports analytics best selling' },
      { path: '/admin/analytics', icon: Activity, label: 'ট্রাফিক', en: 'Traffic', keywords: 'traffic analytics visitors views product pageviews' },
    ],
  },
  {
    key: 'settings',
    label: 'সেটিংস',
    en: 'Settings',
    items: [
      { path: '/admin/delivery', icon: Truck, label: 'ডেলিভারি', en: 'Delivery', keywords: 'delivery shipping charge area' },
      { path: '/admin/payments', icon: CreditCard, label: 'পেমেন্ট', en: 'Payment', keywords: 'payment method bkash nagad' },
      { path: '/admin/staff', icon: UserCog, label: 'স্টাফ', en: 'Staff', keywords: 'staff team employee access' },
    ],
  },
]

const dhakaTime = (date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)

const dhakaDate = (date, isEn) =>
  new Intl.DateTimeFormat(isEn ? 'en-GB' : 'bn-BD', {
    timeZone: 'Asia/Dhaka',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)

const useMediaDesktop = () => {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  )
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const query = window.matchMedia('(min-width: 1024px)')
    const onChange = (event) => setIsDesktop(event.matches)
    setIsDesktop(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])
  return isDesktop
}

const AdminShell = () => {
  const { user, logout, orders, markSupplierOrder } = useAuth()
  const { products } = useProducts()
  const { lang, setLang } = useAdminLang()
  const isEn = lang === 'en'
  const tx = (bn, en) => (isEn ? en : bn)
  const navigate = useNavigate()
  const location = useLocation()
  const [menuQuery, setMenuQuery] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const searchInputRef = useRef(null)
  const isDesktop = useMediaDesktop()
  const menuBtnRef = useRef(null)
  const wasNavOpen = useRef(false)
  const [forwardPass, setForwardPass] = useState(0)
  const [storeReady, setStoreReady] = useState(
    () => !isSupabaseConfigured || adminStoreStatus().loaded
  )
  const [storeError, setStoreError] = useState(false)
  const [storeRetry, setStoreRetry] = useState(0)
  const autoForwardTried = useRef(new Set())
  const autoForwardRunning = useRef(false)
  const { settings, saveSettingsNow } = useSettings()
  const staged = useStagedChanges()

  useEffect(() => {
    // Returning focus to the menu button after the drawer closes keeps
    // keyboard users from being dropped at the top of the page.
    if (!navOpen && wasNavOpen.current) menuBtnRef.current?.focus?.()
    wasNavOpen.current = navOpen
  }, [navOpen])

  useEffect(() => {
    if (!user || user.role !== 'admin') {
      navigate('/login?admin=1')
    }
  }, [user, navigate])

  // Never let the admin edit a public/redacted catalogue. Wait for the full
  // admin store pull (which includes costs, supplier fields and expenses).
  useEffect(() => {
    if (!isSupabaseConfigured || user?.role !== 'admin') return undefined
    if (adminStoreStatus().loaded) {
      setStoreReady(true)
      setStoreError(false)
      return undefined
    }
    let alive = true
    setStoreError(false)
    pullStoreWithStatus()
      .then((result) => {
        if (!alive) return
        const changed = Array.isArray(result?.changed) ? result.changed : []
        if (changed.length > 0) {
          window.dispatchEvent(new CustomEvent('gb:remote', { detail: changed }))
          if (changed.some((key) => key === 'categories' || key === 'brands' || key === 'pages')) {
            window.dispatchEvent(new Event('storage'))
          }
        }
        if (result?.failed?.length > 0 || !adminStoreStatus().loaded) {
          setStoreError(true)
          return
        }
        setStoreReady(true)
      })
      .catch(() => {
        if (alive) setStoreError(true)
      })
    return () => {
      alive = false
    }
  }, [user?.role, storeRetry])

  // The sidebar is a slide-over drawer on phones/tablets; close it after a
  // navigation or with Escape so it never covers the page it opened.
  useEffect(() => {
    setNavOpen(false)
    setMenuQuery('')
    setSearchFocused(false)
  }, [location.pathname])

  // Live Dhaka clock shown in the sidebar footer.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])

  // Pressing "/" anywhere outside a form field jumps straight to menu search.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      event.preventDefault()
      searchInputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!navOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setNavOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navOpen])

  // COD orders that contain only ResellerHub products are forwarded to the
  // supplier automatically while the admin panel is open. This is the safe
  // path: the admin session can save the supplier status to the cloud, so the
  // same order is never sent twice (unlike an anonymous checkout call).
  // Prepaid orders and mixed orders are never forwarded here.
  useEffect(() => {
    if (user?.role !== 'admin' || autoForwardRunning.current) return
    const list = Array.isArray(orders) ? orders : []
    if (list.length === 0) return

    const productById = new Map()
    const productBySlug = new Map()
    ;(products || []).forEach((product) => {
      if (!product) return
      if (product.id != null) productById.set(String(product.id), product)
      if (product.slug) productBySlug.set(String(product.slug), product)
    })

    // Only orders placed after this panel first saw the feature are forwarded
    // automatically. The pre-existing backlog stays manual, so an old COD order
    // that was already handled elsewhere is never sent to the supplier twice.
    const forwardFromKey = 'gb_rh_order_forward_from'
    let forwardFrom = 0
    try {
      const saved = Number(localStorage.getItem(forwardFromKey) || 0)
      if (saved > 0) {
        forwardFrom = saved
      } else {
        // First run: include the last hour so a just-placed test order is not
        // ignored, but leave older orders for a manual decision.
        forwardFrom = Date.now() - 60 * 60 * 1000
        localStorage.setItem(forwardFromKey, String(forwardFrom))
      }
    } catch {
      forwardFrom = Date.now()
    }

    const createdAtOf = (order) =>
      new Date(order?.createdAt || order?.created_at || 0).getTime()

    const now = Date.now()
    const eligible = (order) => {
      if (!order || order.id == null) return false
      if (autoForwardTried.current.has(String(order.id))) return false
      if (String(order.paymentMethod || '').toLowerCase() !== 'cod') return false
      if (order.status !== 'Pending') return false
      if (order.supplierOrder && order.supplierOrder.status !== 'failed') return false
      const createdAt = createdAtOf(order)
      if (!createdAt || createdAt < forwardFrom) return false
      if (now - createdAt > 7 * 24 * 60 * 60 * 1000) return false
      const items = Array.isArray(order.items) ? order.items : []
      if (items.length === 0) return false
      return items.every((item) => {
        const product =
          productById.get(String(item.id)) ||
          productBySlug.get(String(item.slug || '')) ||
          null
        return Boolean(item.supplierId || item.sourceSite || product?.supplierId)
      })
    }

    // Give a checkout-time forward a minute to finish before the panel
    // considers the same order, so it can never be sent twice.
    const MIN_AGE = 60 * 1000
    const ready = []
    let youngest = 0
    list.forEach((order) => {
      if (!eligible(order)) return
      const createdAt = createdAtOf(order)
      if (now - createdAt < MIN_AGE) {
        if (!youngest || createdAt > youngest) youngest = createdAt
        return
      }
      ready.push(order)
    })

    if (ready.length === 0) {
      if (!youngest) return undefined
      const delay = Math.max(1000, MIN_AGE - (now - youngest) + 500)
      const timer = setTimeout(() => setForwardPass((pass) => pass + 1), delay)
      return () => clearTimeout(timer)
    }

    autoForwardRunning.current = true
    let forwarded = 0
    ;(async () => {
      for (const order of ready) {
        autoForwardTried.current.add(String(order.id))
        try {
          const result = await forwardOrderToResellerHub(order, { admin: true })
          if (result?.ok && result.supplierOrder) {
            markSupplierOrder(order.id, result.supplierOrder)
            forwarded += 1
          }
        } catch {
          /* the manual button in Admin → অর্ডার stays available */
        }
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
      autoForwardRunning.current = false
      if (forwarded > 0) {
        toast.success(`${forwarded}টি COD অর্ডার ResellerHub-এ পাঠানো হয়েছে`)
      }
      // Scan again in case an order arrived while this batch was running.
      setForwardPass((pass) => pass + 1)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, products, user?.role, forwardPass])

  // Pick up new ResellerHub products and fresh stock every 20 minutes while
  // the admin panel is open. The check runs once a minute and compares against
  // a shared timestamp, so extra tabs, a refreshed page or a sleeping laptop
  // never cause duplicate syncs. Selling prices are preserved by the merge.
  useEffect(() => {
    if (user?.role !== 'admin') return undefined
    let cancelled = false
    const attempt = async () => {
      if (cancelled || !resellerHubAutoSyncDue()) return
      const result = await runResellerHubAutoSync()
      if (!cancelled && result?.ok && result.added > 0) {
        toast.success(`ResellerHub থেকে ${result.added}টি নতুন পণ্য অটো যোগ হয়েছে`)
      }
    }
    const firstRun = setTimeout(attempt, 2500)
    const timer = setInterval(attempt, 60 * 1000)
    return () => {
      cancelled = true
      clearTimeout(firstRun)
      clearInterval(timer)
    }
  }, [user?.role])

  // Warn before a refresh/close throws away unsaved admin edits.
  useEffect(() => {
    if (staged.length === 0) return undefined
    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [staged.length])

  if (!user || user.role !== 'admin') {
    return null
  }

  if (!storeReady) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#FBF9F5] px-4" data-no-i18n>
        <div className="glass-card w-full max-w-sm p-6 text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[#F1E4D6] border-t-[#C0560A]" />
          <p className="text-sm text-[#666666]">
            {storeError
              ? isEn
                ? 'Could not load admin data.'
                : 'অ্যাডমিন ডেটা লোড করা যায়নি।'
              : isEn
                ? 'Loading admin data...'
                : 'অ্যাডমিন ডেটা লোড হচ্ছে...'}
          </p>
          {storeError && (
            <button
              type="button"
              onClick={() => {
                setStoreError(false)
                setStoreRetry((count) => count + 1)
              }}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white shadow-[0_12px_24px_-14px_rgba(192,86,10,0.65)] transition hover:bg-brand-dark"
            >
              {isEn ? 'Retry' : 'আবার চেষ্টা করুন'}
            </button>
          )}
        </div>
      </div>
    )
  }

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  const handleSaveAll = () => {
    const ok = saveSettingsNow() && commitAllStaged()
    if (ok !== false) {
      toast.success(isEn ? 'All changes saved' : 'সব পরিবর্তন সেভ হয়েছে')
    } else {
      toast.error(isEn ? 'Could not save. Try again.' : 'সেভ করা যায়নি, আবার চেষ্টা করুন।')
    }
  }

  const query = menuQuery.trim().toLowerCase()
  const pendingOrders = (Array.isArray(orders) ? orders : []).filter(
    (order) => order?.status === 'Pending'
  ).length
  // Matches both language labels plus English keywords, so "product" finds পণ্য
  // and "পণ্য" finds Products no matter which language the panel is in. A group
  // name also matches every page inside it (e.g. "settings").
  const filteredGroups = menuGroups
    .map((group) => {
      const groupMatches =
        query &&
        (group.label.toLowerCase().includes(query) || group.en.toLowerCase().includes(query))
      return {
        ...group,
        items: query
          ? group.items.filter(
              (item) =>
                groupMatches ||
                item.label.toLowerCase().includes(query) ||
                item.en.toLowerCase().includes(query) ||
                item.keywords.includes(query) ||
                item.path.toLowerCase().includes(query)
            )
          : group.items,
      }
    })
    .filter((group) => group.items.length > 0)

  // Active navigation uses a path-boundary check so /admin/pages never lights
  // up a sibling route whose path merely shares the same prefix.
  const isItemActive = (item) =>
    item.exact
      ? location.pathname === item.path
      : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
  const currentItem = menuGroups
    .flatMap((group) => group.items)
    .filter(isItemActive)
    .sort((a, b) => b.path.length - a.path.length)[0]
  const pageTitle = currentItem
    ? isEn
      ? currentItem.en
      : currentItem.label
    : isEn
      ? 'Admin Dashboard'
      : 'অ্যাডমিন ড্যাশবোর্ড'

  const isDashboard = location.pathname === '/admin'
  const displayName = String(user?.name || 'Admin').trim() || 'Admin'
  const firstName = displayName.split(/\s+/)[0]
  const avatarSrc =
    user?.avatar || user?.photo || user?.photoURL || user?.picture || user?.avatar_url || ''
  const avatarInitial = displayName.charAt(0).toUpperCase()
  const headerTitle = isDashboard
    ? tx(`স্বাগতম, ${firstName}!`, `Hi, ${firstName}!`)
    : pageTitle
  const headerSubtitle = isDashboard
    ? tx(
        'আপনার স্টোরের পারফরম্যান্স এক নজরে দেখুন',
        'Welcome back! Here’s what’s happening with your store today.'
      )
    : tx('আপনার অনলাইন স্টোর পরিচালনা করুন', 'Manage your online store')
  const searchResults = query
    ? filteredGroups
        .flatMap((group) =>
          group.items.map((item) => ({
            ...item,
            groupLabel: group.hideLabel ? '' : isEn ? group.en : group.label,
          }))
        )
        .slice(0, 8)
    : []
  const syncInfo = isSupabaseConfigured
    ? tx(
        'অ্যাডমিনের পরিবর্তন Supabase দিয়ে সব ডিভাইসে সিঙ্ক হয়।',
        'Admin changes sync to all devices through Supabase.'
      )
    : tx(
        'শুধু এই ডিভাইসে — সব ডিভাইসে সিঙ্ক করতে Vercel-এ VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY যোগ করুন।',
        'This device only — add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY on Vercel to sync across devices.'
      )
  const syncLabel = isSupabaseConfigured
    ? tx('ক্লাউড সিঙ্ক চালু', 'Cloud sync on')
    : tx('শুধু এই ডিভাইসে', 'This device only')
  const syncAria = isSupabaseConfigured
    ? tx('ক্লাউড সিঙ্ক চালু। সিঙ্কের বিস্তারিত দেখুন', 'Cloud sync on. Show sync details')
    : tx('শুধু এই ডিভাইসে। সিঙ্কের বিস্তারিত দেখুন', 'This device only. Show sync details')

  const submitSearch = (event) => {
    event.preventDefault()
    const first = searchResults[0]
    if (!first) return
    navigate(first.path)
    setMenuQuery('')
    setSearchFocused(false)
    searchInputRef.current?.blur()
  }

  return (
    <div className="admin-shell flex h-dvh min-h-0 overflow-hidden bg-[#FBF9F5]">
      <div className="flex h-full w-full min-h-0">
        {/* Sidebar — static on desktop, slide-over drawer on small screens */}
        {navOpen && (
          <button
            type="button"
            aria-label={tx('মেনু বন্ধ করুন', 'Close menu')}
            onClick={() => setNavOpen(false)}
            className="fixed inset-0 z-30 bg-ink/35 backdrop-blur-sm lg:hidden"
          />
        )}
        <aside
          id="admin-sidebar"
          aria-label={tx('অ্যাডমিন নেভিগেশন', 'Admin navigation')}
          aria-hidden={!navOpen && !isDesktop ? 'true' : undefined}
          inert={!navOpen && !isDesktop ? '' : undefined}
          className={`admin-sidebar admin-sidebar-light admin-scroll-warm fixed inset-y-0 left-0 z-40 flex h-full w-[270px] max-w-[86vw] shrink-0 flex-col overflow-hidden transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 ${
            navOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="shrink-0 px-4 pb-3 pt-5">
            <Link
              to="/admin"
              onClick={() => setMenuQuery('')}
              aria-label={settings.siteName || 'Kinile.com'}
              className="block rounded-2xl bg-white px-3.5 py-2.5 shadow-[0_10px_26px_-20px_rgba(120,72,30,0.35)] ring-1 ring-[#F0E5D9] transition hover:ring-[#F48721]/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A]"
            >
              {settings.siteLogo ? (
                <SafeImage
                  src={settings.siteLogo}
                  alt={settings.siteName || 'Kinile.com'}
                  loading="eager"
                  className="h-9 w-auto max-w-[168px] object-contain object-left"
                />
              ) : (
                <span className="flex items-center gap-2 text-[#0E2A66]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FFB25B] to-[#EF4A23] text-white">
                    <ShoppingBag size={17} />
                  </span>
                  <span className="truncate text-[17px] font-extrabold leading-none tracking-tight">
                    {settings.siteName || 'Kinile.com'}
                  </span>
                </span>
              )}
            </Link>
            <p className="mt-2.5 px-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#A0907F]">
              Admin Dashboard
            </p>

            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[#F3E6D8] bg-gradient-to-br from-[#FFF8F1] to-white p-2.5 shadow-[0_10px_24px_-22px_rgba(192,86,10,0.35)]">
              {avatarSrc ? (
                <SafeImage
                  src={avatarSrc}
                  alt={displayName}
                  loading="eager"
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-[#F48721]/35"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FFB25B] to-[#EF4A23] text-sm font-bold text-white shadow-[0_8px_18px_-8px_rgba(239,74,35,0.75)]"
                >
                  {avatarInitial}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-[#222831]" data-no-i18n>
                  {displayName}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-[#7A7067]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#18864B] shadow-[0_0_0_3px_rgba(24,134,75,0.12)]" />
                  {tx('অ্যাডমিন প্যানেল', 'Admin Panel')}
                </p>
              </div>
            </div>
          </div>

          <nav className="admin-scroll-warm flex-1 space-y-4 overflow-y-auto px-3 pb-3">
            {menuGroups.map((group) => (
              <div key={group.key}>
                {!group.hideLabel && (
                  <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A0907F]">
                    {isEn ? group.en : group.label}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const isActive = isItemActive(item)
                    const badge = item.path === '/admin/orders' ? pendingOrders : 0
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setMenuQuery('')}
                        className={`admin-nav-link flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition ${
                          isActive
                            ? 'admin-nav-active bg-gradient-to-r from-[#FFF1E4] via-[#FFF7F0] to-transparent font-semibold text-[#B5500A] ring-1 ring-inset ring-[#F48721]/25'
                            : 'text-[#4B5563] hover:bg-[#FFF5EB] hover:text-[#222831]'
                        }`}
                      >
                        <Icon
                          size={17}
                          strokeWidth={isActive ? 2.2 : 1.8}
                          className="shrink-0"
                        />
                        <span className="min-w-0 flex-1 truncate">{isEn ? item.en : item.label}</span>
                        {badge > 0 && (
                          <span
                            title={isEn ? `${badge} pending orders` : `${badge}টি অর্ডার অপেক্ষমাণ`}
                            className="ml-auto shrink-0 rounded-full bg-gradient-to-r from-[#F48721] to-[#E8531F] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow-[0_4px_10px_-4px_rgba(192,86,10,0.8)]"
                          >
                            {badge > 99 ? '99+' : badge}
                          </span>
                        )}
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="mt-auto shrink-0 space-y-3 border-t border-[#EFE4D7] p-3">
            <div
              className="rounded-2xl border border-[#F0E4D6] bg-white p-3.5 shadow-[0_12px_28px_-24px_rgba(120,72,30,0.35)]"
              data-no-i18n
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[22px] font-bold leading-none tracking-tight text-[#222831] tabular-nums">
                    {dhakaTime(now)}
                  </p>
                  <p className="mt-1.5 text-[11px] text-[#7A7067]">{dhakaDate(now, isEn)}</p>
                </div>
                <span
                  className={`mt-0.5 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-[0.12em] ring-1 ${
                    isSupabaseConfigured
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      : 'bg-amber-50 text-amber-700 ring-amber-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isSupabaseConfigured ? 'bg-[#18864B]' : 'bg-amber-500'
                    }`}
                  />
                  {isSupabaseConfigured ? 'Live' : 'Local'}
                </span>
              </div>
              <p className="mt-2.5 text-[10px] text-[#9A8C80]">
                {isEn ? 'Dhaka, Bangladesh · GMT+6' : 'ঢাকা, বাংলাদেশ · GMT+6'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="admin-press flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F48721] via-[#DC6517] to-[#C0560A] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_14px_28px_-14px_rgba(192,86,10,0.65)] ring-1 ring-inset ring-white/20 transition hover:brightness-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F48721]"
            >
              <LogOut size={16} />
              {tx('লগআউট', 'Log out')}
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex h-full min-w-0 flex-1 flex-col">
          <header className="admin-topbar admin-topbar-light z-20 shrink-0 px-4 py-3 sm:px-6 sm:py-3.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <button
                  type="button"
                  ref={menuBtnRef}
                  onClick={() => setNavOpen(true)}
                  aria-label={tx('মেনু খুলুন', 'Open menu')}
                  aria-expanded={navOpen}
                  aria-controls="admin-sidebar"
                  className="-ml-1 shrink-0 rounded-xl p-2 text-[#52525B] transition hover:bg-[#FFF3E7] hover:text-[#222831] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A]/50 lg:hidden"
                >
                  <Menu size={20} />
                </button>
                <div className="min-w-0" data-no-i18n>
                  <h1 className="truncate text-[15px] font-bold tracking-tight text-[#222831] sm:text-[17px]">
                    {headerTitle}
                  </h1>
                  <p className="hidden truncate text-[11.5px] text-[#7A7067] sm:block">
                    {headerSubtitle}
                  </p>
                </div>
              </div>

              <form
                onSubmit={submitSearch}
                role="search"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false)
                }}
                className="relative order-3 w-full lg:order-2 lg:w-52 xl:w-64 2xl:w-72"
              >
                <div className="relative">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A8C80]"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={menuQuery}
                    onChange={(event) => {
                      setMenuQuery(event.target.value)
                      setSearchFocused(true)
                    }}
                    onFocus={() => setSearchFocused(true)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setMenuQuery('')
                        setSearchFocused(false)
                        event.currentTarget.blur()
                      }
                    }}
                    placeholder={tx('মেনু খুঁজুন…', 'Search menu…')}
                    aria-label={tx('অ্যাডমিন মেনু খুঁজুন', 'Search admin menu')}
                    aria-expanded={searchFocused && Boolean(query)}
                    aria-controls="admin-search-results"
                    autoComplete="off"
                    className="w-full rounded-xl border border-[#EADFD2] bg-white py-2 pl-9 pr-9 text-[13px] text-[#222831] placeholder:text-[#A99B8E] shadow-[0_1px_2px_rgba(34,40,49,0.04)] transition focus:border-[#F48721] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C0560A]/15"
                  />
                  {menuQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuQuery('')
                        searchInputRef.current?.focus()
                      }}
                      aria-label={tx('সার্চ মুছুন', 'Clear search')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#8A7C6F] transition hover:bg-[#FFF3E7] hover:text-[#222831]"
                    >
                      <X size={13} />
                    </button>
                  ) : (
                    <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-[#EADFD2] bg-[#FFF8F1] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#9A8C80] sm:block">
                      /
                    </kbd>
                  )}
                </div>

                {searchFocused && query && (
                  <div
                    id="admin-search-results"
                    onMouseDown={(event) => event.preventDefault()}
                    className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-[#EFE3D6] bg-white p-1.5 shadow-[0_24px_50px_-20px_rgba(34,40,49,0.28)] lg:left-auto lg:right-0 lg:w-80"
                  >
                    {searchResults.length > 0 ? (
                      <ul className="admin-scroll-warm max-h-80 overflow-y-auto">
                        {searchResults.map((item) => {
                          const Icon = item.icon
                          return (
                            <li key={item.path}>
                              <Link
                                to={item.path}
                                onClick={() => {
                                  setMenuQuery('')
                                  setSearchFocused(false)
                                  searchInputRef.current?.blur()
                                }}
                                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] text-[#3F4650] transition hover:bg-[#FFF4E9] hover:text-[#222831]"
                              >
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FFF4E8] text-[#C0560A] ring-1 ring-inset ring-[#F6E4D0]">
                                  <Icon size={14} />
                                </span>
                                <span className="min-w-0 flex-1 truncate">
                                  {isEn ? item.en : item.label}
                                </span>
                                {item.groupLabel ? (
                                  <span className="shrink-0 text-[10px] text-[#9A8C80]">
                                    {item.groupLabel}
                                  </span>
                                ) : null}
                              </Link>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="px-3 py-3 text-[12.5px] text-[#7A7067]">
                        {isEn
                          ? `No page named “${menuQuery.trim()}”.`
                          : `“${menuQuery.trim()}” নামে কোনো পেজ নেই।`}
                      </p>
                    )}
                  </div>
                )}
              </form>

              <div className="order-2 flex shrink-0 items-center justify-end gap-1.5 sm:gap-2 lg:order-3">
                {staged.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveAll}
                    className="admin-press inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F48721] to-[#C0560A] px-3 text-[12px] font-semibold text-white shadow-[0_12px_24px_-14px_rgba(192,86,10,0.65)] ring-1 ring-inset ring-white/20 transition hover:brightness-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A]"
                  >
                    <Save size={14} />
                    {isEn ? `Save (${staged.length})` : `সেভ (${staged.length})`}
                  </button>
                )}

                <div
                  className="flex items-center gap-0.5 rounded-xl border border-[#EDE2D5] bg-white p-0.5 shadow-[0_1px_2px_rgba(34,40,49,0.04)]"
                  data-no-i18n
                  role="group"
                  aria-label="Admin language"
                >
                  <Languages size={13} className="mx-1 hidden text-[#9A8C80] sm:block" />
                  <button
                    type="button"
                    onClick={() => setLang('bn')}
                    aria-pressed={!isEn}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                      !isEn
                        ? 'bg-[#FFF1E3] text-[#B5500A] shadow-[inset_0_0_0_1px_rgba(244,135,33,0.35)]'
                        : 'text-[#766A5E] hover:text-[#222831]'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    aria-pressed={isEn}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                      isEn
                        ? 'bg-[#FFF1E3] text-[#B5500A] shadow-[inset_0_0_0_1px_rgba(244,135,33,0.35)]'
                        : 'text-[#766A5E] hover:text-[#222831]'
                    }`}
                  >
                    English
                  </button>
                </div>

                <Link
                  to="/admin/orders"
                  title={isEn ? 'Pending orders' : 'অপেক্ষমাণ অর্ডার'}
                  aria-label={
                    pendingOrders > 0
                      ? isEn
                        ? `${pendingOrders} pending orders`
                        : `${pendingOrders}টি অর্ডার অপেক্ষমাণ`
                      : isEn
                        ? 'Orders'
                        : 'অর্ডার'
                  }
                  className="relative hidden h-9 w-9 items-center justify-center rounded-xl text-[#5F5750] transition hover:bg-[#FFF3E7] hover:text-[#222831] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A]/50 xl:inline-flex"
                >
                  <Bell size={16} />
                  {pendingOrders > 0 && (
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#EF4A23] shadow-[0_0_0_3px_rgba(239,74,35,0.18)] ring-2 ring-[#FFFCF8]" />
                  )}
                </Link>

                <button
                  type="button"
                  onClick={() => toast(syncInfo, { icon: isSupabaseConfigured ? '☁️' : '⚠️', duration: 6000 })}
                  title={syncInfo}
                  aria-label={syncAria}
                  className={`admin-press inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[11px] font-semibold ring-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A]/50 ${
                    isSupabaseConfigured
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100'
                      : 'bg-amber-50 text-amber-700 ring-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {isSupabaseConfigured ? <Cloud size={15} /> : <CloudOff size={15} />}
                  <span className="hidden 2xl:inline">{syncLabel}</span>
                </button>

                <a
                  href="/"
                  target="_blank"
                  rel="noreferrer"
                  title={tx('সাইট দেখুন', 'View site')}
                  aria-label={tx('নতুন ট্যাবে সাইট দেখুন', 'View site in a new tab')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-medium text-[#52525B] transition hover:bg-[#FFF3E7] hover:text-[#222831] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C0560A]/50"
                >
                  <Globe size={16} />
                  <span className="hidden xl:inline">{tx('সাইট দেখুন', 'View site')}</span>
                </a>

                <div
                  className="flex items-center gap-2 pl-0.5"
                  title={displayName}
                  data-no-i18n
                >
                  {avatarSrc ? (
                    <SafeImage
                      src={avatarSrc}
                      alt={displayName}
                      loading="eager"
                      className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-[#F48721]/40"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FFB25B] to-[#EF4A23] text-sm font-bold text-white shadow-[0_8px_18px_-8px_rgba(239,74,35,0.75)]"
                    >
                      {avatarInitial}
                    </span>
                  )}
                  <span className="hidden leading-tight xl:block">
                    <span className="block max-w-[110px] truncate text-[12px] font-semibold text-[#222831]">
                      {displayName}
                    </span>
                    <span className="block text-[10px] text-[#8A7C6F]">
                      {tx('অ্যাডমিন', 'Admin')}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </header>

          <div
            key={location.pathname}
            className={`admin-page min-h-0 flex-1 overflow-y-auto overscroll-contain ${
              isDashboard ? 'admin-scroll-warm bg-[#FBF9F5]' : 'bg-[#F6F1EA]'
            }`}
          >
            <div
              className={`min-h-full p-4 sm:p-6 lg:p-8 ${
                isDashboard ? 'admin-dashboard-surface' : ''
              }`}
            >
              <Outlet />
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

const AdminLayout = () => (
  <AdminLanguageProvider>
    <AdminShell />
  </AdminLanguageProvider>
)

export default AdminLayout
