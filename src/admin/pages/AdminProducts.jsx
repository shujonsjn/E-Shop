import { useState, useEffect } from 'react'
import { Plus, Edit, Trash2, Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useProducts } from '../../context/ProductsContext'
import { getMergedCategories } from '../../utils/mergeCategories'
import { pullStore, readLocal, saveStore } from '../../services/store'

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

  useEffect(() => {
    try {
      const saved = localStorage.getItem('gb_admin_categories')
      if (saved) setAdminCategories(JSON.parse(saved))
    } catch {}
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
        missing.push(product)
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

  const catalogSources = [
    { key: 'vision', label: 'Vision', path: 'data/vision-catalog.json', button: 'Vision সব পণ্য ইমপোর্ট' },
    { key: 'showpiece', label: 'Showpiece', path: 'data/showpiece-catalog.json', button: 'Showpiece পণ্য ইমপোর্ট', updateExisting: true },
    { key: 'new', label: 'নতুন পণ্য', path: 'data/new-products-catalog.json', button: 'নতুন পণ্য ইমপোর্ট', updateExisting: true },
  ]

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

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">ছবি</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">নাম</th>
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
