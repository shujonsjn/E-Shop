import { useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate, Link, useLocation } from 'react-router-dom'
import { LayoutDashboard, Package, ShoppingBag, Users, LogOut, Star, FolderTree, Truck, Megaphone, CreditCard, Calculator, BarChart3, UserCog, FileText, Layout, File, Globe, Cloud, CloudOff, Search, X, MessageSquare, Languages, Save, Zap, Activity, Menu, CalendarClock } from 'lucide-react'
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

const AdminShell = () => {
  const { user, logout, orders, markSupplierOrder } = useAuth()
  const { products } = useProducts()
  const { lang, setLang } = useAdminLang()
  const isEn = lang === 'en'
  const navigate = useNavigate()
  const location = useLocation()
  const [menuQuery, setMenuQuery] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  )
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
  }, [location.pathname])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    const query = window.matchMedia('(min-width: 1024px)')
    const onChange = (event) => setIsDesktop(event.matches)
    setIsDesktop(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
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
      <div className="flex h-screen items-center justify-center bg-gray-50 px-4" data-no-i18n>
        <div className="card w-full max-w-sm p-6 text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-gray-200 border-t-[#EF4A23]" />
          <p className="text-sm text-gray-600">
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
              className="btn-primary mt-4 px-4 py-2 text-sm"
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

  return (
    <div className="flex h-dvh min-h-0 overflow-hidden bg-gray-50">
      <div className="flex h-full w-full min-h-0">
        {/* Sidebar — static on desktop, slide-over drawer on small screens */}
        {navOpen && (
          <button
            type="button"
            aria-label={isEn ? 'Close menu' : 'মেনু বন্ধ করুন'}
            onClick={() => setNavOpen(false)}
            className="fixed inset-0 z-30 bg-gray-900/40 lg:hidden"
          />
        )}
        <aside
          id="admin-sidebar"
          aria-label={isEn ? 'Admin navigation' : 'অ্যাডমিন নেভিগেশন'}
          aria-hidden={!navOpen && !isDesktop ? 'true' : undefined}
          inert={!navOpen && !isDesktop ? '' : undefined}
          className={`admin-sidebar fixed inset-y-0 left-0 z-40 flex h-full w-64 shrink-0 flex-col overflow-hidden border-r border-gray-200 bg-white shadow-sm transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 ${
            navOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="border-b border-gray-200 p-4">
            <Link to="/admin" className="flex items-center gap-2">
              {settings.siteLogo ? (
                <SafeImage
                  src={settings.siteLogo}
                  alt={settings.siteName || 'Kinile.com'}
                  loading="eager"
                  className="h-9 w-auto max-w-[150px] object-contain"
                />
              ) : (
                <span className="text-xl font-extrabold leading-none tracking-tight text-[#EF4A23]">
                  {settings.siteName || 'Kinile.com'}
                </span>
              )}
            </Link>
            <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-gray-200/80 bg-gray-50/80 p-2">
              {user?.avatar || user?.photo || user?.photoURL || user?.picture || user?.avatar_url ? (
                <SafeImage
                  src={user.avatar || user.photo || user.photoURL || user.picture || user.avatar_url}
                  alt={user?.name || 'Admin'}
                  loading="eager"
                  className="h-9 w-9 shrink-0 rounded-full object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EF4A23] text-sm font-bold text-white"
                >
                  {(user?.name || 'A').trim().charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold text-gray-900"
                  data-no-i18n
                >
                  {user?.name || 'Admin'}
                </p>
                <p className="truncate text-[11px] text-gray-500">
                  {isEn ? 'Admin Panel' : 'অ্যাডমিন প্যানেল'}
                </p>
              </div>
            </div>
          </div>

          <div className="border-b border-gray-200 p-3">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="search"
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setMenuQuery('')
                }}
                placeholder={isEn ? 'Search menu…' : 'মেনু খুঁজুন…'}
                aria-label={isEn ? 'Search admin menu' : 'অ্যাডমিন মেনু খুঁজুন'}
                className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2 pl-9 pr-8 text-sm text-gray-800 placeholder:text-gray-400 focus:border-[#EF4A23] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#EF4A23]/30"
              />
              {menuQuery && (
                <button
                  type="button"
                  onClick={() => setMenuQuery('')}
                  aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <nav className="p-3 space-y-3 flex-1 overflow-y-auto">
            {filteredGroups.map((group) => (
              <div key={group.key}>
                {!group.hideLabel && (
                  <p className="px-3 mb-1 text-[11px] font-semibold text-gray-400 tracking-wider">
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
                        className={`admin-nav-link flex items-center gap-3 px-3 py-2 rounded-lg transition text-sm ${
                          isActive
                            ? 'admin-nav-active bg-[#EF4A23]/10 text-[#EF4A23] font-semibold'
                            : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                        }`}
                      >
                        <Icon size={18} className="shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{isEn ? item.en : item.label}</span>
                        {badge > 0 && (
                          <span
                            title={isEn ? `${badge} pending orders` : `${badge}টি অর্ডার অপেক্ষমাণ`}
                            className="ml-auto shrink-0 rounded-full bg-[#EF4A23] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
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
            {filteredGroups.length === 0 && (
              <p className="px-3 py-2 text-sm text-gray-500">
                {isEn
                  ? `No page named “${menuQuery.trim()}”.`
                  : `“${menuQuery.trim()}” নামে কোনো পেজ নেই।`}
              </p>
            )}
          </nav>

          <div className="p-3 border-t border-gray-200">
            <button
              onClick={handleLogout}
              className="admin-nav-link flex items-center gap-3 px-3 py-2 rounded-lg text-gray-700 hover:bg-red-50 hover:text-red-600 w-full transition text-sm"
            >
              <LogOut size={18} />
              <span>{isEn ? 'Log out' : 'লগআউট'}</span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex h-full min-w-0 flex-1 flex-col">
          <header className="admin-topbar z-20 shrink-0 border-b border-gray-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6 sm:py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  ref={menuBtnRef}
                  onClick={() => setNavOpen(true)}
                  aria-label={isEn ? 'Open menu' : 'মেনু খুলুন'}
                  aria-expanded={navOpen}
                  aria-controls="admin-sidebar"
                  className="-ml-1 shrink-0 rounded-lg p-2 text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4A23]/40 lg:hidden"
                >
                  <Menu size={20} />
                </button>
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-gray-900 sm:text-lg">
                    {pageTitle}
                  </p>
                  <p className="hidden truncate text-sm text-gray-500 sm:block">
                    {isEn ? 'Manage your online store' : 'আপনার অনলাইন স্টোর পরিচালনা করুন'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
                {staged.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveAll}
                    className="admin-press inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#d63a16]"
                  >
                    <Save size={15} />
                    {isEn ? `Save (${staged.length})` : `সেভ (${staged.length})`}
                  </button>
                )}
                <div
                  className="flex items-center gap-0.5 rounded-lg border border-gray-200 bg-gray-50 p-0.5"
                  data-no-i18n
                  role="group"
                  aria-label="Admin language"
                >
                  <Languages size={14} className="mx-1 text-gray-500" />
                  <button
                    type="button"
                    onClick={() => setLang('bn')}
                    aria-pressed={!isEn}
                    className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                      !isEn ? 'bg-white text-[#EF4A23] shadow-sm' : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    aria-pressed={isEn}
                    className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                      isEn ? 'bg-white text-[#EF4A23] shadow-sm' : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    English
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const info = isSupabaseConfigured
                      ? isEn
                        ? 'Admin changes sync to all devices through Supabase.'
                        : 'অ্যাডমিনের পরিবর্তন Supabase দিয়ে সব ডিভাইসে সিঙ্ক হয়।'
                      : isEn
                        ? 'This device only — add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY on Vercel to sync across devices.'
                        : 'শুধু এই ডিভাইসে — সব ডিভাইসে সিঙ্ক করতে Vercel-এ VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY যোগ করুন।'
                    toast(info, { icon: isSupabaseConfigured ? '☁️' : '⚠️', duration: 6000 })
                  }}
                  title={
                    isSupabaseConfigured
                      ? isEn
                        ? 'Admin changes sync to all devices through Supabase.'
                        : 'অ্যাডমিনের পরিবর্তন Supabase দিয়ে সব ডিভাইসে সিঙ্ক হয়।'
                      : isEn
                        ? 'This device only — add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY on Vercel to sync across devices.'
                        : 'শুধু এই ডিভাইসে — সব ডিভাইসে সিঙ্ক করতে Vercel-এ VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY যোগ করুন।'
                  }
                  aria-label={
                    isSupabaseConfigured
                      ? isEn
                        ? 'Cloud sync on. Show sync details'
                        : 'ক্লাউড সিঙ্ক চালু। সিঙ্কের বিস্তারিত দেখুন'
                      : isEn
                        ? 'This device only. Show sync details'
                        : 'শুধু এই ডিভাইসে। সিঙ্কের বিস্তারিত দেখুন'
                  }
                  className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4A23]/40 ${
                    isSupabaseConfigured ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {isSupabaseConfigured ? <Cloud size={14} /> : <CloudOff size={14} />}
                  <span className="hidden sm:inline">
                    {isSupabaseConfigured
                      ? isEn
                        ? 'Cloud sync on'
                        : 'ক্লাউড সিঙ্ক চালু'
                      : isEn
                        ? 'This device only'
                        : 'শুধু এই ডিভাইসে'}
                  </span>
                </button>
                <a
                  href="/"
                  target="_blank"
                  rel="noreferrer"
                  title={isEn ? 'View site' : 'সাইট দেখুন'}
                  aria-label={isEn ? 'View site in a new tab' : 'নতুন ট্যাবে সাইট দেখুন'}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-gray-700 transition hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4A23]/40"
                >
                  <Globe size={16} />
                  <span className="hidden sm:inline">{isEn ? 'View site' : 'সাইট দেখুন'}</span>
                </a>
              </div>
            </div>
          </header>
          <div key={location.pathname} className="admin-page min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 lg:p-8">
            <Outlet />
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
