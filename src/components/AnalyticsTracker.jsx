import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { trackPageView } from '../utils/analytics'

// React Router keeps the document loaded, so gtag/fbq never see a navigation
// on their own. This sends one page view per route change (and skips /admin).
const AnalyticsTracker = () => {
  const location = useLocation()
  const lastPath = useRef('')

  useEffect(() => {
    const path = `${location.pathname}${location.search}`
    if (path === lastPath.current) return
    lastPath.current = path
    trackPageView(path)
  }, [location.pathname, location.search])

  return null
}

export default AnalyticsTracker
