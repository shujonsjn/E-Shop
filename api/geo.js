// Coarse visitor location for the admin traffic screen.
//
// Vercel adds geo headers to every request at the edge. This endpoint only
// forwards the country and city back to the page, so no IP address is stored
// anywhere and no third-party geo service is called. When the headers are
// missing (local dev, self-hosting), it returns empty strings and the client
// simply records an unknown location.

const decode = (value) => {
  const text = String(value || '')
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, message: 'Method not allowed' })
    return
  }

  const country = String(req.headers['x-vercel-ip-country'] || '')
    .trim()
    .toUpperCase()
    .slice(0, 2)
  const city = decode(req.headers['x-vercel-ip-city']).trim().slice(0, 60)

  res.status(200).json({ ok: true, country, city })
}
