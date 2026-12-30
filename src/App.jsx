import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import MobileBottomNav from './components/MobileBottomNav'
import WhatsAppFloat from './components/WhatsAppFloat'
import Home from './pages/Home'
import PageSkeleton from './components/PageSkeleton'

// Every storefront screen except the home page is split into its own chunk, so
// a visitor only downloads the code for the page they are actually viewing.
const Products = lazy(() => import('./pages/Products'))
const ProductDetail = lazy(() => import('./pages/ProductDetail'))
const Cart = lazy(() => import('./pages/Cart'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const Checkout = lazy(() => import('./pages/Checkout'))
const OrderSuccess = lazy(() => import('./pages/OrderSuccess'))
const Track = lazy(() => import('./pages/Track'))
const MyOrders = lazy(() => import('./pages/MyOrders'))
const Wishlist = lazy(() => import('./pages/Wishlist'))
const Account = lazy(() => import('./pages/Account'))
const Brands = lazy(() => import('./pages/Brands'))
const BrandDetail = lazy(() => import('./pages/BrandDetail'))
const ContentPage = lazy(() => import('./pages/ContentPage'))
const NotFound = lazy(() => import('./pages/NotFound'))

// Admin is split into its own chunks so shoppers never download the panel.
const AdminLayout = lazy(() => import('./admin/layout/AdminLayout'))
const AdminDashboard = lazy(() => import('./admin/pages/AdminDashboard'))
const AdminProducts = lazy(() => import('./admin/pages/AdminProducts'))
const AdminProductForm = lazy(() => import('./admin/pages/AdminProductForm'))
const AdminCategories = lazy(() => import('./admin/pages/AdminCategories'))
const AdminOrders = lazy(() => import('./admin/pages/AdminOrders'))
const AdminReturns = lazy(() => import('./admin/pages/AdminReturns'))
const AdminUsers = lazy(() => import('./admin/pages/AdminUsers'))
const AdminStaff = lazy(() => import('./admin/pages/AdminStaff'))
const AdminProfile = lazy(() => import('./admin/pages/AdminProfile'))
const AdminReviews = lazy(() => import('./admin/pages/AdminReviews'))
const AdminDelivery = lazy(() => import('./admin/pages/AdminDelivery'))
const AdminMarketing = lazy(() => import('./admin/pages/AdminMarketing'))
const AdminFlashSale = lazy(() => import('./admin/pages/AdminFlashSale'))
const AdminSocial = lazy(() => import('./admin/pages/AdminSocial'))
const AdminPayments = lazy(() => import('./admin/pages/AdminPayments'))
const AdminAccounts = lazy(() => import('./admin/pages/AdminAccounts'))
const AdminReports = lazy(() => import('./admin/pages/AdminReports'))
const AdminAnalytics = lazy(() => import('./admin/pages/AdminAnalytics'))
const AdminSiteContent = lazy(() => import('./admin/pages/AdminSiteContent'))
const AdminHomeLayout = lazy(() => import('./admin/pages/AdminHomeLayout'))
const AdminPages = lazy(() => import('./admin/pages/AdminPages'))
const AdminBrands = lazy(() => import('./admin/pages/AdminBrands'))

const RouteFallback = () => (
  <div className="container-gb py-12 text-center text-sm text-ink-muted">Loading…</div>
)

const ScrollToTop = () => {
  const { pathname } = useLocation()
  useEffect(() => {
    try {
      window.scrollTo({ top: 0, behavior: 'instant' })
    } catch {
      window.scrollTo(0, 0)
    }
  }, [pathname])
  return null
}

function App() {
  const { pathname } = useLocation()
  const isAdmin = pathname.startsWith('/admin')

  return (
    <div className="flex min-h-screen flex-col">
      <ScrollToTop />
      <Navbar />
      <main className={`flex-grow ${isAdmin ? '' : 'pb-14 lg:pb-0'}`}>
        <Suspense fallback={isAdmin ? <RouteFallback /> : <PageSkeleton />}>
          <Routes>
          <Route path="/" element={<Home />} />

          {/* Shop */}
          <Route path="/shop" element={<Products />} />
          <Route path="/collections/:categorySlug" element={<Products />} />
          <Route path="/collections/:categorySlug/:subSlug" element={<Products />} />
          <Route path="/search" element={<Products />} />
          <Route path="/offer-zone" element={<Products />} />

          {/* Products */}
          <Route path="/products/:slug" element={<ProductDetail />} />
          <Route path="/product/:id" element={<ProductDetail />} />

          {/* Cart & checkout */}
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order-success/:id" element={<OrderSuccess />} />

          {/* Tracking */}
          <Route path="/track" element={<Track />} />
          <Route path="/track/:orderId" element={<Track />} />
          <Route path="/order-tracking/:orderId" element={<Track />} />

          {/* Auth & account */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/account" element={<Account />} />
          <Route path="/my/orders" element={<MyOrders />} />
          <Route path="/my/wishlists" element={<Wishlist />} />
          <Route path="/my-orders" element={<MyOrders />} />

          {/* Brands & content */}
          <Route path="/brands" element={<Brands />} />
          <Route path="/brand/:slug" element={<BrandDetail />} />
          <Route path="/page/:slug" element={<ContentPage />} />

          {/* Admin */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="home-layout" element={<AdminHomeLayout />} />
            <Route path="pages" element={<AdminPages />} />
            <Route path="site-content" element={<AdminSiteContent />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="products/add" element={<AdminProductForm />} />
            <Route path="products/edit/:id" element={<AdminProductForm />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="brands" element={<AdminBrands />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="returns" element={<AdminReturns />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="staff" element={<AdminStaff />} />
            <Route path="profile" element={<AdminProfile />} />
            <Route path="reviews" element={<AdminReviews />} />
            <Route path="delivery" element={<AdminDelivery />} />
            <Route path="marketing" element={<AdminMarketing />} />
            <Route path="flash-sale" element={<AdminFlashSale />} />
            <Route path="social" element={<AdminSocial />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="accounts" element={<AdminAccounts />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="analytics" element={<AdminAnalytics />} />
          </Route>

          <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!isAdmin && <Footer />}
      <MobileBottomNav />
      {!isAdmin && <WhatsAppFloat />}
    </div>
  )
}

export default App
