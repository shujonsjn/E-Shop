import { useState, useEffect, useCallback } from 'react'
import { Plus, Edit, Trash2, Download, Info, Cloud, Check, CloudUpload, Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useProducts } from '../../context/ProductsContext'
import { getMergedCategories } from '../../utils/mergeCategories'
import { pullStore, readLocal, readRemote, saveStore } from '../../services/store'
import { isSupabaseConfigured } from '../../lib/supabase'

const catalogSources = [
  {
    key: 'vision',
    label: 'Vision',
    site: 'vision.com.bd',
    siteUrl: 'https://vision.com.bd/',
    path: 'data/vision-catalog.json',
    button: 'Vision সব পণ্য ইমপোর্ট',
  },
  {
    key: 'showpiece',
    label: 'Showpiece',
    site: 'resellkori.com',
    siteUrl: 'https://resellkori.com/product-category/showpiece/',
    path: 'data/showpiece-catalog.json',
    button: 'Showpiece পণ্য ইমপোর্ট',
    updateExisting: true,
  },
  {
    key: 'new',
    label: 'নতুন পণ্য',
    site: 'resellkori.com',
    siteUrl: 'https://resellkori.com/',
    path: 'data/new-products-catalog.json',
    button: 'নতুন পণ্য ইমপোর্ট',
    updateExisting: true,
  },
]

const sourceBadgeClass = {
  vision: 'bg-blue-50 text-blue-700 border-blue-200',
  showpiece: 'bg-purple-50 text-purple-700 border-purple-200',
  new: 'bg-orange-50 text-orange-700 border-orange-200',
}

const shortDate = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

// One row-level note that answers "where did this product come from?".
// Products imported after this update carry their own `importSource`; older
// imports are matched against the bundled catalogues by slug or name.
const ProductSourceBadge = ({ product, origin }) => {
  const explicit =
    product.importSource && typeof product.importSource === 'object' ? product.importSource : null
  const matched =
    origin.bySlug.get(product.slug) || origin.byName.get(normalizeName(product.name)) || null
  const source =
    explicit ||
    matched ||
    (product.sourceSite
      ? {
          key: 'new',
          label: 'ক্যাটালগ',
          site: product.sourceSite,
          siteUrl: product.sourceUrl || '',
        }
      : null)

  if (!source) {
    return (
      <span className="inline-flex px-2 py-0.5 rounded-full border border-gray-200 bg-gray-50 text-[11px] text-gray-600">
        নিজে যোগ করা
      </span>
    )
  }

  const key = source.key || 'new'
  const config = catalogSources.find((item) => item.key === key)
  const site = source.site || config?.site || ''
  const siteUrl = source.siteUrl || config?.siteUrl || ''
  return (
    <div className="space-y-1">
      <span
        className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-medium ${sourceBadgeClass[key] || sourceBadgeClass.new}`}
        title={
          explicit?.at
            ? `ইমপোর্ট: ${shortDate(explicit.at)} (${source.label} ক্যাটালগ)`
            : `${source.label} ক্যাটালগের পণ্য`
        }
      >
        {source.label}
      </span>
      {site &&
        (siteUrl ? (
          <a
            href={siteUrl}
            target="_blank"
            rel="noreferrer"
            className="block text-[11px] font-medium text-blue-600 hover:underline"
            title={`${site} থেকে নেওয়া`}
          >
            {site}
          </a>
        ) : (
          <p className="text-[11px] text-gray-500">{site}</p>
        ))}
      <p className="text-[11px] text-gray-500">
        {explicit?.at ? shortDate(explicit.at) : 'ক্যাটালগে আছে'}
      </p>
    </div>
  )
}

const categoryName = (slug) =>
  getMergedCategories({ includeEmpty: true }).find((category) => category.slug === slug)?.name || slug

// "VISION Kettle EK 013" and "Kettle EK 013" must dedupe to the same key, so an
// import never duplicates a product the admin already added by hand.
const normalizeName = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/^vision\s*/, '')
    .replace(/[^a-z0-9]/g, '')

const childListOf = (category) => {
  const list =
    (Array.isArray(category.subcategoryList) && category.subcategoryList.length > 0
      ? category.subcategoryList
      : null) ||
    (Array.isArray(category.children) && category.children.length > 0 ? category.children : null) ||
    (Array.isArray(category.subcategories) ? category.subcategories : [])
  return list
    .filter(Boolean)
    .map((sub) => {
      if (typeof sub === 'string') {
        return { slug: sub.toLowerCase().replace(/\s+/g, '-'), name: sub, name_bn: '' }
      }
      return {
        slug: sub.slug || String(sub.name || '').toLowerCase().replace(/\s+/g, '-'),
        name: sub.name || sub.slug || '',
        name_bn: sub.name_bn || '',
      }
    })
    .filter((sub) => sub.slug)
}

// Add only the Vision categories/sub-categories that are missing. Admin edits
// (renamed categories, custom photos, deleted rows) are always preserved.
const mergeCatalogCategories = (catalogCategories) => {
  const stored = readLocal('categories')
  const merged = (Array.isArray(stored) ? stored : []).map((category) => ({
    ...category,
    subcategoryList: childListOf(category),
  }))
  let changed = false

  for (const root of catalogCategories || []) {
    if (!root || !root.slug) continue
    const existing = merged.find((category) => category.slug === root.slug)
    if (!existing) {
      const children = (root.children || [])
        .filter((child) => child && child.slug)
        .map((child) => ({
          slug: child.slug,
          name: child.name || child.slug,
          name_bn: child.name_bn || '',
        }))
      merged.push({
        id: Date.now() + merged.length,
        slug: root.slug,
        name: root.name || root.slug,
        name_bn: root.name_bn || '',
        image: '',
        enabled: true,
        subcategoryList: children,
        subcategories: children.map((child) => child.name),
        children,
      })
      changed = true
      continue
    }

    const current = existing.subcategoryList
    const missing = (root.children || []).filter(
      (child) => child && child.slug && !current.some((sub) => sub.slug === child.slug)
    )
    if (missing.length > 0) {
      const next = [
        ...current,
        ...missing.map((child) => ({
          slug: child.slug,
          name: child.name || child.slug,
          name_bn: child.name_bn || '',
        })),
      ]
      existing.subcategoryList = next
      existing.subcategories = next.map((child) => child.name)
      existing.children = next
      changed = true
    }
  }

  return changed ? merged : null
}

const AdminProducts = () => {
  const { products, deleteProduct, replaceProducts } = useProducts()
  const navigate = useNavigate()
  const [adminCategories, setAdminCategories] = useState([])
  const [importing, setImporting] = useState('')
  const [origin, setOrigin] = useState({ bySlug: new Map(), byName: new Map() })
  // Which products already exist in the shared cloud catalog. The list can
  // contain products that were added/imported only on this device, and those
  // are invisible to visitors until they are pushed.
  const [cloud, setCloud] = useState({ ids: new Set(), slugs: new Set(), ready: false })
  const [pushing, setPushing] = useState('')

  const loadCloud = useCallback(async () => {
    const remote = await readRemote('products')
    const ids = new Set()
    const slugs = new Set()
    ;(Array.isArray(remote) ? remote : []).forEach((product) => {
      if (product && product.id != null) ids.add(String(product.id))
      if (product && product.slug) slugs.add(String(product.slug))
    })
    setCloud({ ids, slugs, ready: true })
  }, [])

  const isInCloud = (product) =>
    Boolean(
      product &&
        (cloud.ids.has(String(product.id)) || (product.slug && cloud.slugs.has(String(product.slug))))
    )

  useEffect(() => {
    try {
      const saved = localStorage.getItem('gb_admin_categories')
      if (saved) setAdminCategories(JSON.parse(saved))
    } catch {}
  }, [])

  useEffect(() => {
    loadCloud()
  }, [loadCloud])

  // Build the fallback source lookup for products imported before the
  // importSource tag existed. Newest catalogues win when a product appears in
  // more than one bundle.
  useEffect(() => {
    let cancelled = false
    const loadOrigins = async () => {
      const baseUrl = import.meta.env.BASE_URL || '/'
      const rootUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
      const bySlug = new Map()
      const byName = new Map()
      for (const source of [...catalogSources].reverse()) {
        try {
          const response = await fetch(`${rootUrl}${source.path}`, { cache: 'no-store' })
          if (!response.ok) continue
          const catalog = await response.json()
          for (const product of catalog.products || []) {
            if (!product) continue
            const label = {
              key: source.key,
              label: source.label,
              site: product.sourceSite || source.site,
              siteUrl: product.sourceUrl || source.siteUrl,
            }
            if (product.slug && !bySlug.has(product.slug)) bySlug.set(product.slug, label)
            const nameKey = normalizeName(product.name)
            if (nameKey && !byName.has(nameKey)) byName.set(nameKey, label)
          }
        } catch {
          /* a missing bundle only hides its badge; the list still renders */
        }
      }
      if (!cancelled) setOrigin({ bySlug, byName })
    }
    loadOrigins()
    return () => {
      cancelled = true
    }
  }, [])

  const handleAdd = () => {
    navigate('/admin/products/add')
  }

  const handleEdit = (product) => {
    navigate(`/admin/products/edit/${product.id}`)
  }

  const handleDelete = (id) => {
    if (confirm('আপনি কি নিশ্চিত এই পণ্যটি মুছে ফেলতে চান?')) {
      deleteProduct(id)
    }
  }

  // Upload a single product to the shared catalog. The cloud copy is pulled
  // first so products that exist only in the cloud are never dropped.
  const handlePush = async (product) => {
    if (pushing) return
    if (!isSupabaseConfigured) {
      toast.error('ক্লাউড কনফিগার করা নেই, পণ্য পাঠানো যাবে না')
      return
    }
    setPushing(String(product.id))
    try {
      await pullStore()
      const stored = readLocal('products')
      const byId = new Map()
      ;(Array.isArray(stored) ? stored : products).forEach((item) => {
        if (item && item.id != null) byId.set(String(item.id), item)
      })
      products.forEach((item) => {
        if (item && item.id != null && !byId.has(String(item.id))) byId.set(String(item.id), item)
      })
      byId.set(String(product.id), { ...(byId.get(String(product.id)) || {}), ...product })
      replaceProducts([...byId.values()])

      // Give the debounced save time to reach Supabase, then confirm.
      await new Promise((resolve) => setTimeout(resolve, 1500))
      await loadCloud()
      const remote = await readRemote('products')
      const saved = (Array.isArray(remote) ? remote : []).some(
        (item) =>
          item &&
          (String(item.id) === String(product.id) ||
            (product.slug && item.slug && String(item.slug) === String(product.slug)))
      )
      if (saved) {
        toast.success(`“${product.name}” ক্লাউডে পাঠানো হয়েছে`)
      } else {
        toast.error('ক্লাউডে সেভ হয়নি — অ্যাডমিন হিসেবে লগইন আছে কি না দেখুন')
      }
    } catch (error) {
      console.error(error)
      toast.error('পণ্যটি ক্লাউডে পাঠানো যায়নি, আবার চেষ্টা করুন')
    } finally {
      setPushing('')
    }
  }

  // One-click import of a bundled catalogue (Vision or Showpiece) with local
  // photos and bilingual descriptions. Products that already exist (same slug
  // or same normalised name) are skipped — except Showpiece, which also
  // refreshes the selling/purchase prices of products it already imported.
  const handleImportCatalog = async (source) => {
    if (importing) return
    setImporting(source.key)
    try {
      // Refresh cloud state first. If the admin presses the button before the
      // first pull finishes, merging only with the in-memory list could replace
      // the whole cloud catalog with a partial one.
      await pullStore()
      const stored = readLocal('products')
      const base = Array.isArray(stored) ? stored : products
      const byId = new Map(base.map((product) => [String(product.id), product]))
      products.forEach((product) => {
        if (!byId.has(String(product.id))) byId.set(String(product.id), product)
      })
      const current = [...byId.values()]

      const baseUrl = import.meta.env.BASE_URL || '/'
      const catalogUrl = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}${source.path}`
      const response = await fetch(catalogUrl, { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const catalog = await response.json()
      const catalogProducts = Array.isArray(catalog.products) ? catalog.products : []

      const existingSlugs = new Set(current.map((product) => product.slug).filter(Boolean))
      const existingNames = new Set(
        current.map((product) => normalizeName(product.name)).filter(Boolean)
      )
      // Lookup tables so an existing product can be found by slug or name and
      // its price can be refreshed instead of being skipped.
      const bySlug = new Map()
      const byName = new Map()
      const mergedById = new Map(current.map((product) => [String(product.id), product]))
      current.forEach((product) => {
        if (product.slug) bySlug.set(product.slug, product)
        const key = normalizeName(product.name)
        if (key) byName.set(key, product)
      })

      const seen = new Set()
      const missing = []
      let updatedCount = 0
      for (const product of catalogProducts) {
        const slug = product && product.slug
        const nameKey = normalizeName(product && product.name) || (slug ? `slug:${slug}` : '')
        if (!slug || !nameKey) continue

        const existing = bySlug.get(slug) || byName.get(nameKey)
        if (existing) {
          // Vision keeps its old behaviour (never touch a product the admin
          // already has). Showpiece is a price feed: Market Price -> selling
          // price, Reseller Price -> purchase price, and the fake discount is
          // cleared. Everything else the admin edited stays as it is.
          if (!source.updateExisting) continue
          const nextPrice = Math.max(0, Math.round(Number(product.price) || 0))
          const nextBuy = Math.max(0, Math.round(Number(product.buyPrice) || 0))
          const nextOld = Math.max(0, Math.round(Number(product.oldPrice) || 0))
          if (
            Number(existing.price) === nextPrice &&
            Number(existing.buyPrice ?? 0) === nextBuy &&
            Number(existing.oldPrice ?? 0) === nextOld
          ) {
            continue
          }
          const updated = {
            ...existing,
            price: nextPrice,
            buyPrice: nextBuy,
            oldPrice: nextOld,
          }
          mergedById.set(String(existing.id), updated)
          if (updated.slug) bySlug.set(updated.slug, updated)
          byName.set(nameKey, updated)
          updatedCount += 1
          continue
        }

        if (existingSlugs.has(slug) || existingNames.has(nameKey)) continue
        if (seen.has(slug) || seen.has(nameKey)) continue
        seen.add(slug)
        seen.add(nameKey)
        missing.push({
          ...product,
          importSource: {
            key: source.key,
            label: source.label,
            site: product.sourceSite || source.site,
            siteUrl: product.sourceUrl || source.siteUrl,
            path: source.path,
            at: new Date().toISOString(),
          },
        })
      }

      if (missing.length === 0 && updatedCount === 0) {
        toast(`${source.label}-এর সব পণ্য আগেই যোগ করা আছে`)
        return
      }

      const summary = [
        missing.length > 0 ? `${missing.length}টি নতুন পণ্য যোগ` : '',
        updatedCount > 0 ? `${updatedCount}টি পণ্যের দাম আপডেট` : '',
      ].filter(Boolean).join(' ও ')
      if (
        !confirm(
          `${source.label} ক্যাটালগ থেকে ${summary} করা হবে। অন্য তথ্য আগের মতোই থাকবে। চালিয়ে যাবেন?`
        )
      ) {
        return
      }

      // Categories are merged (never overwritten) so the new products land in
      // the right collections without touching the admin's own edits.
      const mergedCategories = mergeCatalogCategories(catalog.categories)
      if (mergedCategories) saveStore('categories', mergedCategories)

      replaceProducts([...missing, ...mergedById.values()])
      window.dispatchEvent(new CustomEvent('gb:remote', { detail: ['categories', 'products'] }))
      loadCloud()
      const done = [
        missing.length > 0 ? `${missing.length}টি নতুন পণ্য যোগ হয়েছে` : '',
        updatedCount > 0 ? `${updatedCount}টি পণ্যের দাম আপডেট হয়েছে` : '',
      ].filter(Boolean).join(' এবং ')
      toast.success(`${source.label}: ${done}`)
    } catch (error) {
      console.error(error)
      toast.error(`${source.label} ক্যাটালগ ডাউনলোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।`)
    } finally {
      setImporting('')
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">পণ্য</h1>
          <p className="text-gray-500 mt-1">আপনার পণ্যের তালিকা পরিচালনা করুন</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {catalogSources.map((source) => (
            <button
              key={source.key}
              onClick={() => handleImportCatalog(source)}
              disabled={Boolean(importing)}
              className="flex items-center bg-white border border-gray-300 text-gray-800 px-4 py-2 rounded-lg hover:border-gray-900 transition disabled:opacity-60 disabled:cursor-wait"
              title={source.button}
            >
              <Download size={18} className="mr-2" />
              {importing === source.key ? 'ইমপোর্ট হচ্ছে…' : source.button}
            </button>
          ))}
          <button
            onClick={handleAdd}
            className="flex items-center bg-[#EF4A23] text-white px-4 py-2 rounded-lg hover:bg-[#d63a16] transition"
          >
            <Plus size={18} className="mr-2" />
            নতুন পণ্য
          </button>
        </div>
      </div>

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3">
        <Info size={16} className="mt-0.5 shrink-0 text-blue-600" />
        <div>
          <p className="text-sm font-semibold text-gray-800">সোর্স নোট</p>
          <p className="mt-0.5 text-xs leading-relaxed text-gray-600">
            প্রতিটি পণ্যের “সোর্স” কলামে দেখা যাচ্ছে সেটি কোন সাইট থেকে নেওয়া হয়েছে। Vision → vision.com.bd; Showpiece ও নতুন পণ্য → resellkori.com; resellerhubbd.com থেকে নেওয়া পণ্য (যেমন মিনি রুম হিটার) আলাদাভাবে resellerhubbd.com দেখাবে। “নিজে যোগ করা” মানে পণ্যটি আপনি নিজে অ্যাডমিন প্যানেল থেকে যোগ করেছেন। “ক্লাউড” কলামে সবুজ ☁ ✓ মানে পণ্যটি ক্লাউডে আছে (ওয়েবসাইটে দেখা যাচ্ছে); কমলা <b>Push</b> বাটন মানে পণ্যটি শুধু এই ডিভাইসে আছে — বাটনে চাপলেই সবার জন্য লাইভ হবে।
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ছবি</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">নাম</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">সোর্স</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ক্লাউড</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ক্যাটাগরি</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">দাম</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">কাজ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {products.map((product) => (
              <tr key={product.id} className="hover:bg-gray-50 transition">
                <td className="px-6 py-4">
                  <img src={product.images?.[0] || product.image} alt={product.name} className="w-14 h-14 object-cover rounded-lg" />
                </td>
                <td className="px-6 py-4 text-gray-900 font-medium">{product.name}</td>
                <td className="px-6 py-4">
                  <ProductSourceBadge product={product} origin={origin} />
                </td>
                <td className="px-6 py-4">
                  {!cloud.ready ? (
                    <span className="text-xs text-gray-400">…</span>
                  ) : isInCloud(product) ? (
                    <span
                      className="inline-flex items-center gap-1.5 text-green-600"
                      title="ক্লাউডে আছে — ওয়েবসাইটে সবাই দেখতে পাচ্ছে"
                    >
                      <span className="relative inline-flex">
                        <Cloud size={19} />
                        <Check
                          size={10}
                          strokeWidth={4}
                          className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white text-green-600"
                        />
                      </span>
                      <span className="text-[11px] font-medium">লাইভ</span>
                    </span>
                  ) : (
                    <button
                      onClick={() => handlePush(product)}
                      disabled={Boolean(pushing)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 transition hover:bg-orange-100 disabled:opacity-60 disabled:cursor-wait"
                      title="এই পণ্যটি ক্লাউডে পাঠান (তবেই ওয়েবসাইটে দেখা যাবে)"
                    >
                      {pushing === String(product.id) ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CloudUpload size={14} />
                      )}
                      Push
                    </button>
                  )}
                </td>
                <td className="px-6 py-4">
                  <span className="px-2.5 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">{categoryName(product.category)}</span>
                </td>
                <td className="px-6 py-4 text-gray-900 font-medium">
                  ৳{product.price}
                  {Number(product.buyPrice) > 0 && (
                    <span className="ml-2 text-xs font-normal text-gray-500">
                      ক্রয় ৳{product.buyPrice}
                    </span>
                  )}
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2">
                    <button onClick={() => handleEdit(product)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition" title="এডিট">
                      <Edit size={18} />
                    </button>
                    <button onClick={() => handleDelete(product.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition" title="মুছুন">
                      <Trash2 size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {products.length === 0 && (
          <div className="py-12 text-center">
            <p className="text-gray-700 font-medium">এখনো কোনো পণ্য নেই</p>
            <p className="mt-1 text-sm text-gray-500">
              “নতুন পণ্য” চেপে প্রথম পণ্যটি যোগ করুন। কোনো ডেমো পণ্য নিজে থেকে আসে না।
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default AdminProducts
