import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { trackPageView } from '../utils/analytics'
import { trackSiteVisit } from '../services/traffic'
import { useAuth } from '../context/AuthContext'

// React Router keeps the document loaded, so gtag/fbq never see a navigation
// on their own. This sends one page view per route change (and skips /admin).
// The first route is skipped for GA4 because the Google tag itself sends that
// page_view on load; Meta still needs the explicit first PageView.
const AnalyticsTracker = () => {
  const location = useLocation()
  const { user } = useAuth()
  const lastPath = useRef('')
  const firstRun = useRef(true)
  const isStaff = user?.role === 'admin' || user?.role === 'staff'

  useEffect(() => {
    const pathname = location.pathname
    const path = `${pathname}${location.search}`
    if (path === lastPath.current) return
    lastPath.current = path

    // Admin/staff browsing (and the admin login screen itself) must never be
    // counted as customer traffic in GA/Meta or in Admin → ট্রাফিক.
    const isAdminLogin =
      pathname === '/login' &&
      (new URLSearchParams(location.search).get('admin') === '1' ||
        location.state?.from === '/admin')

    const skipGa = firstRun.current
    firstRun.current = false
    if (isStaff || isAdminLogin) return

    trackPageView(path, { skipGa })
    // Anonymous, first-party traffic counter for the admin → ট্রাফিক screen.
    // /admin routes are skipped inside the tracker too.
    trackSiteVisit(path)
  }, [location.pathname, location.search, location.state, isStaff])

  return null
}

export default AnalyticsTracker
