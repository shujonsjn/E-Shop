import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { trackPageView } from '../utils/analytics'
import { trackSiteVisit } from '../services/traffic'

// React Router keeps the document loaded, so gtag/fbq never see a navigation
// on their own. This sends one page view per route change (and skips /admin).
// The first route is skipped for GA4 because the Google tag itself sends that
// page_view on load; Meta still needs the explicit first PageView.
const AnalyticsTracker = () => {
  const location = useLocation()
  const lastPath = useRef('')
  const firstRun = useRef(true)

  useEffect(() => {
    const path = `${location.pathname}${location.search}`
    if (path === lastPath.current) return
    lastPath.current = path
    const skipGa = firstRun.current
    firstRun.current = false
    trackPageView(path, { skipGa })
    // Anonymous, first-party traffic counter for the admin → ট্রাফিক screen.
    // /admin routes are skipped inside the tracker.
    trackSiteVisit(path)
  }, [location.pathname, location.search])

  return null
}

export default AnalyticsTracker
