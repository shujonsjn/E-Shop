import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Plus,
  Edit,
  Trash2,
  Download,
  ChevronDown,
  Info,
  Cloud,
  CloudOff,
  Check,
  CloudUpload,
  Loader2,
  RefreshCw,
  Clock,
  AlertTriangle,
  Search,
  X,
  Package,
  ImageDown,
  CheckCircle2,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useProducts } from '../../context/ProductsContext'
import { getMergedCategories } from '../../utils/mergeCategories'
import { pullStore, readLocal, readRemote, saveStore } from '../../services/store'
import { isSupabaseConfigured } from '../../lib/supabase'
import { getProductSource, isProductUrl } from '../../utils/source'
import {
  downloadProductImagesZip,
  getProductImageUrls,
} from '../../services/productImageExport'
import { AdminPageHeader, AdminStatCard } from '../../components/admin/AdminUI'
import {
  blendCatalogIntoFeed,
  fetchResellerHubCatalog,
  fetchResellerHubFeed,
  mergeResellerHubData,
  resellerHubAutoSyncKey,
  resellerHubLastAttemptKey,
  resellerHubLastSyncKey,
  runResellerHubAutoSync,
} from '../../services/resellerhub'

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
  {
    key: 'resellerhub',
    label: 'ResellerHub',
    site: 'resellerhubbd.com',
    siteUrl:
      'https://resellerhubbd.com/reseller/products?cat=&page=1&per=21&q=&sub=&subsub=&tf=all',
    path: 'data/resellerhub-catalog.json',
    button: 'ResellerHub ইমপোর্ট',
    updateExisting: true,
    custom: 'resellerhub',
  },
]

const sourceBadgeClass = {
  vision: 'bg-blue-50 text-blue-700 border-blue-200',
  showpiece: 'bg-purple-50 text-purple-700 border-purple-200',
  new: 'bg-orange-50 text-orange-700 border-orange-200',
  resellerhub: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

const shortDate = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const shortDateTime = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// One row-level note that answers "where did this product come from?".
// Products imported after this update carry their own `importSource`; older
// imports are matched against the bundled catalogues by slug or name.
const ProductSourceBadge = ({ product, origin }) => {
  const explicit =
    product.importSource && typeof product.importSource === 'object' ? product.importSource : null
  const matched =
    origin.bySlug.get(product.slug) || origin.byName.get(normalizeName(product.name)) || null
  // Supplier products always link to their own supplier page. The old generic
  // catalogue URL is upgraded here at render time, so no cloud re-sync is
  // needed before the exact link works.
  const specific = getProductSource(product)
  const specificSource = specific
    ? {
        key: specific.key || (product.supplierId ? 'resellerhub' : 'new'),
        label: specific.label || (product.supplierId ? 'ResellerHub' : 'সোর্স'),
        site: specific.site,
        siteUrl: specific.url,
        product: specific.product,
      }
    : null
  const exactSpecific = Boolean(specificSource && isProductUrl(specificSource.siteUrl))
  const source = (exactSpecific && specificSource) || explicit || specificSource || matched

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
  const supplierProduct = source.product || ''
  const dateLabel = explicit?.at ? shortDate(explicit.at) : 'ক্যাটালগে আছে'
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
      {siteUrl ? (
        <a
          href={siteUrl}
          target="_blank"
          rel="noreferrer"
          className="block max-w-[210px] text-[11px] font-medium leading-4 text-blue-600 hover:underline"
          title={supplierProduct ? `${supplierProduct} — ${site}` : `${site} থেকে নেওয়া`}
        >
          <span className="line-clamp-2 break-words">{supplierProduct || site}</span>
        </a>
      ) : site ? (
        <p className="text-[11px] text-gray-500">{site}</p>
      ) : null}
      <p className="text-[11px] text-gray-500">
        {supplierProduct && site ? `${site} · ${dateLabel}` : dateLabel}
      </p>
    </div>
  )
}

const categoryName = (slug) =>
  getMergedCategories({ includeEmpty: true }).find((category) => category.slug === slug)?.name || slug

// The list can hold several hundred supplier products, so only this many rows
// are mounted at first; "আরও দেখুন" reveals the rest in pages of the same size.
const PAGE_SIZE = 60

const SORT_OPTIONS = [
  { key: 'default', label: 'আগের মতো' },
  { key: 'name', label: 'নাম (ক → হ)' },
  { key: 'priceAsc', label: 'দাম (কম → বেশি)' },
  { key: 'priceDesc', label: 'দাম (বেশি → কম)' },
  { key: 'stock', label: 'স্টক (কম → বেশি)' },
]

const formatMoney = (value) => {
  const number = Number(value) || 0
  return `৳${number.toLocaleString('en-US')}`
}

const formatBytes = (value) => {
  let size = Number(value) || 0
  if (size < 1024) return `${size} B`
  const units = ['KB', 'MB', 'GB']
  let unit = 0
  size /= 1024
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[unit]}`
}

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
  const [rhSyncing, setRhSyncing] = useState('')
  const [rhLastSync, setRhLastSync] = useState(() => {
    try {
      return localStorage.getItem(resellerHubLastSyncKey) || ''
    } catch {
      return ''
    }
  })
  const [rhAuto, setRhAuto] = useState(() => {
    try {
      return localStorage.getItem(resellerHubAutoSyncKey) !== 'off'
    } catch {
      return true
    }
  })
  const [importMenuOpen, setImportMenuOpen] = useState(false)
  const importMenuRef = useRef(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const noteRef = useRef(null)

  // Image ZIP download (single row or checked rows).
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const selectAllRef = useRef(null)
  const exportAbortRef = useRef(null)
  const [imageExport, setImageExport] = useState(null)

  // Search / filter / sort state for the product table.
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [visibility, setVisibility] = useState('all') // all | cloud | local
  const [sort, setSort] = useState('default')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const searchRef = useRef(null)

  // Close the import menu on an outside click or Escape, like a native menu.
  useEffect(() => {
    if (!importMenuOpen) return
    const onPointerDown = (event) => {
      if (!importMenuRef.current?.contains(event.target)) setImportMenuOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setImportMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [importMenuOpen])

  // The two long help notes now live behind the ⓘ button in the header.
  useEffect(() => {
    if (!noteOpen) return
    const onPointerDown = (event) => {
      if (!noteRef.current?.contains(event.target)) setNoteOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setNoteOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [noteOpen])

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

  // Reading the category tree hits localStorage, so it is resolved once per
  // render instead of once per table row.
  const categoryNames = useMemo(() => {
    const map = new Map()
    getMergedCategories({ includeEmpty: true }).forEach((category) => {
      if (category?.slug) map.set(category.slug, category.name || category.slug)
    })
    return map
  }, [products])

  const categoryOptions = useMemo(() => {
    const options = new Map()
    products.forEach((product) => {
      const slug = String(product?.category || '').trim()
      if (!slug) return
      options.set(slug, categoryNames.get(slug) || slug)
    })
    return [...options.entries()]
      .map(([slug, name]) => ({ slug, name }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'bn'))
  }, [products, categoryNames])

  const normalizedQuery = query.trim().toLowerCase()
  const terms = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : []

  const filtered = useMemo(() => {
    const list = products.filter((product) => {
      if (categoryFilter !== 'all' && String(product?.category || '') !== categoryFilter) return false

      // The live/local switch only makes sense once the cloud list has loaded.
      if (visibility !== 'all' && cloud.ready) {
        const inCloud = isInCloud(product)
        if (visibility === 'cloud' && !inCloud) return false
        if (visibility === 'local' && inCloud) return false
      }

      if (terms.length === 0) return true
      const haystack = [
        product?.name,
        product?.name_bn,
        product?.slug,
        product?.sku,
        product?.brand,
        product?.category,
        categoryNames.get(product?.category),
        product?.supplierId,
        product?.sourceProduct,
        product?.sourceSite,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return terms.every((term) => haystack.includes(term))
    })

    if (sort === 'name') {
      list.sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'bn'))
    } else if (sort === 'priceAsc') {
      list.sort((a, b) => (Number(a?.price) || 0) - (Number(b?.price) || 0))
    } else if (sort === 'priceDesc') {
      list.sort((a, b) => (Number(b?.price) || 0) - (Number(a?.price) || 0))
    } else if (sort === 'stock') {
      list.sort((a, b) => (Number(a?.stock) || 0) - (Number(b?.stock) || 0))
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, categoryFilter, visibility, normalizedQuery, sort, categoryNames, cloud])

  const liveCount = useMemo(
    () => (cloud.ready ? products.filter((product) => isInCloud(product)).length : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, cloud]
  )

  const visibleProducts = filtered.slice(0, visibleCount)
  const filtersActive =
    Boolean(normalizedQuery) || categoryFilter !== 'all' || visibility !== 'all' || sort !== 'default'

  const clearFilters = () => {
    setQuery('')
    setCategoryFilter('all')
    setVisibility('all')
    setSort('default')
  }

  const selectedProducts = useMemo(
    () => products.filter((product) => selectedIds.has(String(product.id))),
    [products, selectedIds]
  )
  const selectedCount = selectedProducts.length
  const filteredSelectedCount = useMemo(
    () => filtered.reduce((count, product) => count + (selectedIds.has(String(product.id)) ? 1 : 0), 0),
    [filtered, selectedIds]
  )
  const allFilteredSelected = filtered.length > 0 && filteredSelectedCount === filtered.length
  const someFilteredSelected = filteredSelectedCount > 0 && !allFilteredSelected
  const exportRunning = imageExport?.status === 'running'
  const bulkExportRunning = exportRunning && imageExport?.singleProductId == null
  const imageExportStatus = imageExport?.status || ''
  const exportPercent =
    imageExport?.totalImages > 0
      ? Math.min(100, Math.round((imageExport.processed / imageExport.totalImages) * 100))
      : 0
  const failedProductNames = []
  if (imageExport?.failures?.length) {
    const seenNames = new Set()
    imageExport.failures.forEach((failure) => {
      const name = String(failure?.productName || '').trim()
      if (!name || seenNames.has(name)) return
      seenNames.add(name)
      failedProductNames.push(name)
    })
  }

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someFilteredSelected
  }, [someFilteredSelected, allFilteredSelected, filtered.length])

  // Drop selections of products that were deleted elsewhere.
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev
      const validIds = new Set(products.map((product) => String(product.id)))
      let changed = false
      const next = new Set()
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id)
        else changed = true
      })
      return changed ? next : prev
    })
  }, [products])

  // Leaving the page must not leave image downloads running in the background.
  useEffect(
    () => () => {
      exportAbortRef.current?.abort()
    },
    []
  )

  // Clean downloads close themselves; partial failures stay visible.
  useEffect(() => {
    if (imageExport?.status !== 'done') return undefined
    if (imageExport.failed > 0 || imageExport.emptyProducts.length > 0) return undefined
    const timer = setTimeout(() => setImageExport(null), 1400)
    return () => clearTimeout(timer)
  }, [imageExport])

  useEffect(() => {
    if (!imageExportStatus || imageExportStatus === 'running') return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setImageExport(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [imageExportStatus])

  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [query, categoryFilter, visibility, sort])

  // Press "/" anywhere on the page to jump into the search box, like the
  // storefront search. Ignored while another field is focused.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const active = document.activeElement
      const tag = active?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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

  const toggleSelectProduct = (id) => {
    if (exportAbortRef.current) return
    const key = String(id)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  // The header checkbox affects only the current search/filter result. Picks
  // made under another filter stay selected and remain in the bulk count.
  const toggleSelectAllFiltered = () => {
    if (exportAbortRef.current || filtered.length === 0) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allFilteredSelected) filtered.forEach((product) => next.delete(String(product.id)))
      else filtered.forEach((product) => next.add(String(product.id)))
      return next
    })
  }

  const clearSelection = () => {
    if (exportAbortRef.current) return
    setSelectedIds(new Set())
  }

  const cancelImageExport = () => {
    exportAbortRef.current?.abort()
  }

  const closeImageExport = () => {
    if (imageExport?.status === 'running') return
    setImageExport(null)
  }

  const runImageExport = async (targets, singleProductId = null) => {
    if (exportAbortRef.current) return
    const list = (Array.isArray(targets) ? targets : []).filter(Boolean)
    if (list.length === 0) return
    const single = singleProductId != null

    const hasAnyImage = list.some((product) => getProductImageUrls(product).length > 0)
    if (!hasAnyImage) {
      toast.error(
        singleProductId != null
          ? 'এই পণ্যে কোনো ছবি নেই'
          : 'সিলেক্ট করা কোনো পণ্যে ছবি নেই'
      )
      return
    }

    const controller = new AbortController()
    exportAbortRef.current = controller
    const singleProduct =
      singleProductId != null
        ? list.find((product) => String(product.id) === String(singleProductId)) || list[0]
        : null
    const singleProductName = singleProduct
      ? String(
          singleProduct.name ||
            singleProduct.name_bn ||
            singleProduct.slug ||
            `product-${singleProduct.id ?? ''}`
        ).trim()
      : ''

    setImageExport({
      status: 'running',
      phase: 'preparing',
      singleProductId: singleProductId != null ? String(singleProductId) : null,
      singleProductName,
      totalProducts: list.length,
      totalImages: 0,
      processed: 0,
      bytes: 0,
      downloaded: 0,
      failed: 0,
      failures: [],
      emptyProducts: [],
      failureKind: '',
    })

    try {
      const result = await downloadProductImagesZip(list, {
        signal: controller.signal,
        single,
        onProgress: (progress) => {
          if (exportAbortRef.current !== controller) return
          setImageExport((prev) => {
            if (!prev || prev.status !== 'running') return prev
            if (progress.phase === 'prepared') {
              return {
                ...prev,
                phase: 'downloading',
                totalImages: progress.total,
                totalProducts: progress.totalProducts,
                emptyProducts: progress.emptyProducts,
              }
            }
            if (progress.phase === 'downloading' || progress.phase === 'packing') {
              return {
                ...prev,
                phase: progress.phase,
                totalImages: progress.total,
                processed: progress.processed,
                bytes: progress.bytes,
                failed: progress.failed,
              }
            }
            return prev
          })
        },
      })

      if (exportAbortRef.current !== controller) return
      setImageExport((prev) =>
        prev
          ? {
              ...prev,
              status: 'done',
              phase: 'done',
              totalImages: result.total,
              processed: result.total,
              bytes: result.bytes,
              downloaded: result.downloaded,
              failed: result.failed,
              failures: result.failures,
              emptyProducts: result.emptyProducts,
            }
          : prev
      )
    } catch (error) {
      if (exportAbortRef.current !== controller) return
      if (error?.name === 'AbortError' || error?.code === 'aborted') {
        setImageExport(null)
        toast('ছবির ডাউনলোড বাতিল হয়েছে')
        return
      }
      if (error?.code === 'no_images' || error?.code === 'no_images_downloaded') {
        const failedResult = error.result || {}
        setImageExport((prev) =>
          prev
            ? {
                ...prev,
                status: 'error',
                phase: 'error',
                failureKind: 'no_images',
                totalImages: failedResult.total ?? prev.totalImages,
                processed: failedResult.total ?? prev.processed,
                bytes: failedResult.bytes ?? prev.bytes,
                downloaded: 0,
                failed: failedResult.failed ?? prev.failed,
                failures: failedResult.failures || prev.failures || [],
                emptyProducts: failedResult.emptyProducts || prev.emptyProducts || [],
              }
            : prev
        )
        return
      }
      console.error(error)
      setImageExport((prev) =>
        prev
          ? {
              ...prev,
              status: 'error',
              phase: 'error',
              failureKind: 'generic',
            }
          : prev
      )
      toast.error('ছবির ZIP তৈরি করা যায়নি, আবার চেষ্টা করুন')
    } finally {
      if (exportAbortRef.current === controller) exportAbortRef.current = null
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

  // ResellerHub has two modes:
  //   catalog → the 525-product bundle checked into public/data (works now)
  //   api     → the live supplier feed (needs RESELLERHUB_API_KEY on Vercel)
  // Both go through the same merge so prices, purchase prices, stock and the
  // supplier product ids stay consistent.
  const handleResellerHubSync = async ({ mode = 'api', silent = false } = {}) => {
    if (rhSyncing) return null
    setRhSyncing(mode)
    try {
      let feed
      if (mode === 'catalog') {
        feed = await fetchResellerHubCatalog()
      } else {
        // Live prices/stock + the bundle's sections, photos and descriptions.
        const [live, catalog] = await Promise.all([
          fetchResellerHubFeed(),
          fetchResellerHubCatalog().catch(() => null),
        ])
        feed = catalog
          ? { ...live, products: blendCatalogIntoFeed(live.products, catalog.products) }
          : live
      }
      // Pull first so a product added on another device is not dropped.
      await pullStore()
      const stored = readLocal('products')
      const base = Array.isArray(stored) && stored.length > 0 ? stored : products
      const byId = new Map(base.map((product) => [String(product.id), product]))
      products.forEach((product) => {
        if (!byId.has(String(product.id))) byId.set(String(product.id), product)
      })
      // Safety net: if this device's local copy is stale or partial, a full
      // replace would silently delete products that still exist in the cloud.
      // Union the cloud row in before merging, so a sync can only add/update.
      const remoteProducts = await readRemote('products')
      if (Array.isArray(remoteProducts)) {
        remoteProducts.forEach((product) => {
          if (product && !byId.has(String(product.id))) byId.set(String(product.id), product)
        })
      }
      const current = [...byId.values()]
      // Never merge supplier categories into an empty list: that would replace
      // the admin's existing categories on the next cloud save. The local copy
      // is normally fresh after pullStore(); the cloud read is a safety net.
      let categories = readLocal('categories') || adminCategories || []
      if (!Array.isArray(categories) || categories.length === 0) {
        const remoteCategories = await readRemote('categories')
        if (Array.isArray(remoteCategories)) categories = remoteCategories
      }
      const merged = mergeResellerHubData({
        feed,
        products: current,
        categories,
        path: mode === 'catalog' ? 'data/resellerhub-catalog.json' : 'api/v1/products',
        now: new Date().toISOString(),
      })

      if (mode === 'catalog' && !silent) {
        const summary = `${merged.added.length}টি নতুন, ${merged.updated.length}টি আপডেট`
        if (
          !confirm(
            `ResellerHub ক্যাটালগ থেকে ${summary} হবে। ক্যাটাগরি ও পণ্য ক্লাউডে সেভ হবে। চালিয়ে যাবেন?`
          )
        ) {
          return null
        }
      }

      if (merged.categoriesChanged) {
        saveStore('categories', merged.categories)
        setAdminCategories(merged.categories)
      }
      replaceProducts(merged.products)

      if (isSupabaseConfigured) {
        // saveStore is debounced and the catalogue can be >2 MB, so wait until
        // the cloud row really contains the merged list before reporting.
        const expected = merged.products.length
        for (let attempt = 0; attempt < 15; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 700))
          const remote = await readRemote('products')
          if (Array.isArray(remote) && remote.length >= expected) break
        }
        await loadCloud()
      }

      const now = new Date().toISOString()
      try {
        localStorage.setItem(resellerHubLastSyncKey, now)
        localStorage.setItem(resellerHubLastAttemptKey, now)
      } catch {}
      setRhLastSync(now)
      window.dispatchEvent(new CustomEvent('gb:remote', { detail: ['categories', 'products'] }))

      if (!silent) {
        const parts = [
          merged.added.length > 0 ? `${merged.added.length}টি নতুন` : '',
          merged.updated.length > 0 ? `${merged.updated.length}টি আপডেট` : '',
          merged.unchanged.length > 0 ? `${merged.unchanged.length}টি অপরিবর্তিত` : '',
        ].filter(Boolean)
        toast.success(`ResellerHub সিঙ্ক: ${parts.join(', ') || 'কোনো পরিবর্তন নেই'}`)
      }
      return merged
    } catch (error) {
      try {
        localStorage.setItem(resellerHubLastAttemptKey, new Date().toISOString())
      } catch {}
      if (!silent) {
        toast.error(error?.message || 'ResellerHub সিঙ্ক ব্যর্থ হয়েছে')
      }
      return null
    } finally {
      setRhSyncing('')
    }
  }

  // The 20-minute auto-sync itself lives in AdminLayout, so it keeps running
  // on every admin page. Here we only reflect its latest timestamp.
  useEffect(() => {
    const onSync = (event) => {
      const at = event?.detail?.at
      if (at) setRhLastSync(at)
    }
    window.addEventListener('gb:rh-sync', onSync)
    return () => window.removeEventListener('gb:rh-sync', onSync)
  }, [])

  const toggleRhAuto = (checked) => {
    setRhAuto(checked)
    try {
      localStorage.setItem(resellerHubAutoSyncKey, checked ? 'on' : 'off')
    } catch {}
    // Turning it back on should not wait for the next minute tick.
    if (checked && !rhSyncing) runResellerHubAutoSync({ force: true })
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
      // Same safety net as the supplier sync: never let a stale local list
      // drop a product that is still present in the cloud.
      const remoteProducts = await readRemote('products')
      if (Array.isArray(remoteProducts)) {
        remoteProducts.forEach((product) => {
          if (product && !byId.has(String(product.id))) byId.set(String(product.id), product)
        })
      }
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
          // Supplier products are excluded: their selling price now belongs to
          // the shop (the ResellerHub sync preserves it), so a catalogue
          // re-import must not quietly raise or lower it.
          if (!source.updateExisting || existing.supplierId) continue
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
        // Vision catalogue entries carry no URL of their own. Resolve the exact
        // supplier product page from the bundled Vision map so the admin panel
        // (and future syncs) keep a working per-product link.
        const productSource = getProductSource(product)
        const exactSource = productSource && isProductUrl(productSource.url) ? productSource : null
        const resolvedSite = product.sourceSite || exactSource?.site || ''
        const resolvedUrl = product.sourceUrl || exactSource?.url || source.siteUrl
        missing.push({
          ...product,
          ...(exactSource
            ? {
                sourceSite: exactSource.site,
                sourceUrl: exactSource.url,
                sourceProduct: exactSource.product || product.name,
              }
            : {}),
          importSource: {
            key: source.key,
            label: source.label,
            site: resolvedSite || source.site,
            siteUrl: resolvedUrl,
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
      <AdminPageHeader
        icon={Package}
        title="পণ্য"
        description="খুঁজুন, ফিল্টার করুন আর এক জায়গা থেকেই পরিচালনা করুন"
        actions={
          <button
            onClick={handleAdd}
            className="inline-flex items-center gap-2 rounded-lg bg-[#EF4A23] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#d63a16]"
          >
            <Plus size={18} />
            নতুন পণ্য
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
          {/* ResellerHub sync controls, moved next to the import button */}
          <div className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-white py-1 pl-1 pr-1.5 shadow-sm">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] font-medium text-emerald-900">
              <input
                type="checkbox"
                checked={rhAuto}
                onChange={(event) => toggleRhAuto(event.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              অটো সিঙ্ক
            </label>
            <span aria-hidden="true" className="h-4 w-px bg-emerald-200" />
            <button
              type="button"
              onClick={() => handleResellerHubSync({ mode: 'api' })}
              disabled={Boolean(rhSyncing)}
              title={
                rhLastSync
                  ? `ResellerHub সিঙ্ক · শেষ ${shortDateTime(rhLastSync)}`
                  : 'ResellerHub সিঙ্ক · এখনো হয়নি'
              }
              className="flex items-center rounded-md px-2 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
            >
              {rhSyncing === 'api' ? (
                <Loader2 size={13} className="mr-1 animate-spin" />
              ) : (
                <RefreshCw size={13} className="mr-1" />
              )}
              এখন সিঙ্ক করুন
            </button>
          </div>

          {/* Both help notes live behind this icon */}
          <div className="relative" ref={noteRef}>
            <button
              type="button"
              onClick={() => setNoteOpen((open) => !open)}
              aria-haspopup="dialog"
              aria-expanded={noteOpen}
              aria-label="নোট দেখুন"
              title="সিঙ্ক ও সোর্স নোট"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-medium transition ${
                noteOpen
                  ? 'border-[#EF4A23] bg-orange-50 text-[#EF4A23]'
                  : 'border-gray-300 bg-white text-gray-700 hover:border-gray-900'
              }`}
            >
              <Info size={17} />
              <span className="hidden sm:inline">নোট</span>
            </button>
            {noteOpen && (
              <div
                role="dialog"
                aria-label="সিঙ্ক ও সোর্স নোট"
                className="fixed left-1/2 top-20 z-50 w-[min(20rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 sm:translate-x-0"
              >
                <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
                  <p className="text-sm font-semibold text-gray-900">নোট</p>
                  <button
                    type="button"
                    onClick={() => setNoteOpen(false)}
                    aria-label="নোট বন্ধ করুন"
                    className="rounded p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="max-h-[65vh] space-y-4 overflow-y-auto p-4">
                  <section>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                      <RefreshCw size={14} /> ResellerHub লাইভ সিঙ্ক
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-gray-600">
                      সাপ্লায়ারের সব পণ্যের ক্রয়মূল্য, স্টক ও ক্যাটাগরি/সাবক্যাটাগরি আপডেট করে এবং
                      নতুন পণ্য স্বয়ংক্রিয়ভাবে যোগ করে (পুরোনো পণ্য ডুপ্লিকেট হয় না)। আপনার সেট করা
                      বিক্রয়মূল্য অপরিবর্তিত থাকে — নতুন পণ্য আসে ক্যাটালগের আসল খুচরা দামে।
                      অ্যাডমিনের লেখা নাম, বিবরণ ও ছবিও আগের মতোই থাকে।
                    </p>
                    <p className="mt-2 text-[11px] text-gray-500">
                      শেষ সিঙ্ক:{' '}
                      <b className="text-gray-700">
                        {rhLastSync ? shortDateTime(rhLastSync) : 'এখনো হয়নি'}
                      </b>
                      {rhSyncing ? ' · চলছে…' : ''}
                    </p>
                    <p className="mt-1 flex items-start gap-1 text-[11px] leading-relaxed text-gray-500">
                      <Clock size={12} className="mt-0.5 shrink-0" />
                      <span>
                        অটো সিঙ্ক অ্যাডমিন প্যানেল খোলা থাকলে <b>প্রতি ২০ মিনিটে একবার</b> চলে —
                        নতুন ResellerHub পণ্য নিজে থেকেই যোগ হয়, স্টক আপডেট হয়, আপনার দেওয়া দাম
                        বদলায় না। সার্ভার থেকে ২৪/৭ সিঙ্কের জন্য Vercel-এ{' '}
                        <b>SUPABASE_SERVICE_ROLE_KEY</b> যোগ করতে হবে।
                      </span>
                    </p>
                  </section>
                  <section className="border-t border-gray-100 pt-3">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                      <Info size={14} /> সোর্স নোট
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-gray-600">
                      প্রতিটি পণ্যের “সোর্স” কলামে দেখা যাচ্ছে সেটি কোন সাইট থেকে নেওয়া হয়েছে।
                      Vision → vision.com.bd; Showpiece ও নতুন পণ্য → resellkori.com;
                      resellerhubbd.com থেকে নেওয়া পণ্য (যেমন মিনি রুম হিটার) আলাদাভাবে
                      resellerhubbd.com দেখাবে। “নিজে যোগ করা” মানে পণ্যটি আপনি নিজে অ্যাডমিন প্যানেল
                      থেকে যোগ করেছেন। “ক্লাউড” কলামে সবুজ ☁ ✓ মানে পণ্যটি ক্লাউডে আছে (ওয়েবসাইটে
                      দেখা যাচ্ছে); কমলা <b>Push</b> বাটন মানে পণ্যটি শুধু এই ডিভাইসে আছে — বাটনে
                      চাপলেই সবার জন্য লাইভ হবে।
                    </p>
                  </section>
                </div>
              </div>
            )}
          </div>

          <div className="relative" ref={importMenuRef}>
            <button
              type="button"
              onClick={() => setImportMenuOpen((open) => !open)}
              disabled={Boolean(importing) || Boolean(rhSyncing)}
              aria-haspopup="menu"
              aria-expanded={importMenuOpen}
              className="flex items-center bg-white border border-gray-300 text-gray-800 px-4 py-2 rounded-lg hover:border-gray-900 transition disabled:opacity-60 disabled:cursor-wait"
            >
              <Download size={18} className="mr-2" />
              {importing || rhSyncing ? 'ইমপোর্ট হচ্ছে…' : 'ইমপোর্ট'}
              <ChevronDown
                size={16}
                className={`ml-2 transition-transform ${importMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {importMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-30 mt-2 w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-xl"
              >
                <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                  ক্যাটালগ
                </p>
                {catalogSources.map((source) => {
                  const busy =
                    importing === source.key ||
                    (source.custom === 'resellerhub' && rhSyncing === 'catalog')
                  return (
                    <button
                      key={source.key}
                      type="button"
                      role="menuitem"
                      disabled={Boolean(importing) || Boolean(rhSyncing)}
                      onClick={() => {
                        setImportMenuOpen(false)
                        if (source.custom === 'resellerhub') {
                          handleResellerHubSync({ mode: 'catalog' })
                        } else {
                          handleImportCatalog(source)
                        }
                      }}
                      title={source.button}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      <Download size={16} className="shrink-0 text-gray-400" />
                      <span className="min-w-0 flex-1 truncate">
                        {busy ? 'ইমপোর্ট হচ্ছে…' : source.button}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {
            key: 'all',
            label: 'মোট পণ্য',
            value: products.length,
            icon: Package,
            tone: 'gray',
          },
          {
            key: 'cloud',
            label: 'ক্লাউডে লাইভ',
            value: cloud.ready ? liveCount : null,
            icon: Cloud,
            tone: 'green',
          },
          {
            key: 'local',
            label: 'শুধু এই ডিভাইস',
            value: cloud.ready ? products.length - liveCount : null,
            icon: CloudOff,
            tone: 'amber',
          },
        ].map(({ key, label, value, icon: Icon, tone }) => (
          <AdminStatCard
            key={key}
            icon={Icon}
            label={label}
            value={value == null ? '…' : value.toLocaleString('en-US')}
            tone={tone}
            active={visibility === key}
            disabled={key !== 'all' && !cloud.ready}
            onClick={() => setVisibility(visibility === key ? 'all' : key)}
            className="py-3"
          />
        ))}
      </div>

      <div className="mb-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              size={18}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setQuery('')
              }}
              placeholder="নাম, SKU, ব্র্যান্ড বা ক্যাটাগরি দিয়ে খুঁজুন…"
              className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-16 text-sm text-gray-900 transition placeholder:text-gray-400 focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                title="সার্চ মুছুন (Esc)"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
              >
                <X size={16} />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-medium text-gray-400 sm:block">
                /
              </kbd>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20 sm:w-52"
              title="ক্যাটাগরি অনুযায়ী দেখুন"
            >
              <option value="all">সব ক্যাটাগরি</option>
              {categoryOptions.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20 sm:w-44"
              title="সাজানোর ধরন"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
          <span>
            {filtersActive
              ? `${filtered.length.toLocaleString('en-US')}টি পণ্য পাওয়া গেছে${
                  products.length ? ` (মোট ${products.length.toLocaleString('en-US')}টি)` : ''
                }`
              : `মোট ${products.length.toLocaleString('en-US')}টি পণ্য`}
            {filtered.length > visibleProducts.length
              ? ` · দেখানো হচ্ছে প্রথম ${visibleProducts.length}টি`
              : ''}
          </span>
          {filtersActive && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-md px-2 py-1 font-medium text-[#EF4A23] transition hover:bg-orange-50"
            >
              সব ফিল্টার মুছুন
            </button>
          )}
        </div>
      </div>

      {selectedCount > 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50/70 px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EF4A23] text-white shadow-sm">
              {bulkExportRunning ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Check size={17} strokeWidth={2.5} />
              )}
            </span>
            <p className="text-sm text-orange-950">
              <span className="font-semibold">{selectedCount.toLocaleString('en-US')}</span>{' '}
              <span>টি পণ্য সিলেক্ট করা হয়েছে</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={clearSelection}
              disabled={exportRunning}
              className="rounded-lg border border-orange-200 bg-white px-3 py-2 text-xs font-semibold text-orange-900 transition hover:border-orange-300 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              সব বাদ দিন
            </button>
            <button
              type="button"
              onClick={() => runImageExport(selectedProducts)}
              disabled={exportRunning}
              title="নির্বাচিত পণ্যের সব ছবি ZIP করে ডাউনলোড করুন"
              className="inline-flex items-center gap-2 rounded-lg bg-[#EF4A23] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#d63a16] disabled:cursor-wait disabled:opacity-60"
            >
              {bulkExportRunning ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <ImageDown size={15} />
              )}
              <span>{bulkExportRunning ? 'ZIP তৈরি হচ্ছে…' : 'নির্বাচিত ছবি ZIP ডাউনলোড'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1020px]">
            <thead>
              <tr className="bg-gray-50/80 text-left text-[11px] uppercase tracking-wide text-gray-500">
                <th className="w-12 pl-5 pr-2 py-3">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    disabled={filtered.length === 0 || exportRunning}
                    title="ফিল্টারে থাকা সব পণ্য সিলেক্ট করুন"
                    aria-label="ফিল্টারে থাকা সব পণ্য সিলেক্ট করুন"
                    className="h-4 w-4 cursor-pointer rounded border-gray-300 align-middle accent-[#EF4A23] disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </th>
                <th className="px-5 py-3 font-semibold">ছবি</th>
                <th className="px-5 py-3 font-semibold">পণ্য</th>
                <th className="px-5 py-3 font-semibold">সোর্স</th>
                <th className="px-5 py-3 font-semibold">ক্লাউড</th>
                <th className="px-5 py-3 font-semibold">ক্যাটাগরি</th>
                <th className="px-5 py-3 font-semibold">দাম</th>
                <th className="px-5 py-3 text-right font-semibold">কাজ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibleProducts.map((product) => {
                const productKey = String(product.id)
                const isSelected = selectedIds.has(productKey)
                const isRowExporting =
                  imageExport?.status === 'running' && imageExport.singleProductId === productKey
                const image = product.images?.[0] || product.image
                const hasStock = product.stock != null && Number.isFinite(Number(product.stock))
                const inStock = hasStock ? Number(product.stock) > 0 : true
                const categoryLabel =
                  categoryNames.get(product.category) || categoryName(product.category) || '—'
                return (
                  <tr
                    key={product.id}
                    className={`transition hover:bg-orange-50/40 ${
                      isSelected ? 'bg-orange-50/50' : ''
                    }`}
                  >
                    <td className="w-12 pl-5 pr-2 py-3.5">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectProduct(product.id)}
                        disabled={exportRunning}
                        title="পণ্য সিলেক্ট করুন"
                        aria-label="পণ্য সিলেক্ট করুন"
                        className="h-4 w-4 cursor-pointer rounded border-gray-300 align-middle accent-[#EF4A23] disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      {image ? (
                        <img
                          src={image}
                          alt={product.name}
                          loading="lazy"
                          className="h-14 w-14 rounded-lg bg-gray-50 object-cover ring-1 ring-gray-100"
                        />
                      ) : (
                        <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-gray-50 text-gray-300 ring-1 ring-gray-100">
                          <Package size={20} />
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <p
                        className="max-w-[280px] truncate font-medium text-gray-900"
                        title={product.name}
                      >
                        {product.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
                        {product.sku ? (
                          <span className="rounded bg-gray-50 px-1.5 py-0.5 font-mono text-[10px] text-gray-600 ring-1 ring-gray-200">
                            SKU {product.sku}
                          </span>
                        ) : null}
                        {product.brand ? <span>{product.brand}</span> : null}
                        {hasStock &&
                          (inStock ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                              স্টক {Number(product.stock).toLocaleString('en-US')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-1.5 py-0.5 font-medium text-red-600">
                              <AlertTriangle size={11} /> স্টক নেই
                            </span>
                          ))}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <ProductSourceBadge product={product} origin={origin} />
                    </td>
                    <td className="px-5 py-3.5">
                      {!cloud.ready ? (
                        <span className="text-xs text-gray-400">…</span>
                      ) : isInCloud(product) ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-100"
                          title="ক্লাউডে আছে — ওয়েবসাইটে সবাই দেখতে পাচ্ছে"
                        >
                          <span className="relative inline-flex">
                            <Cloud size={15} />
                            <Check
                              size={9}
                              strokeWidth={4}
                              className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white text-emerald-600"
                            />
                          </span>
                          লাইভ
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
                          ক্লাউডে পাঠান
                        </button>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className="inline-block max-w-[170px] truncate rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700"
                        title={categoryLabel}
                      >
                        {categoryLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-gray-900">{formatMoney(product.price)}</p>
                      {Number(product.buyPrice) > 0 && (
                        <p className="mt-0.5 text-[11px] text-gray-500">
                          ক্রয় {formatMoney(product.buyPrice)}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => runImageExport([product], product.id)}
                          disabled={exportRunning}
                          className="rounded-lg p-2 text-emerald-600 ring-1 ring-transparent transition hover:bg-emerald-50 hover:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-40"
                          title="ছবি ডাউনলোড (ZIP)"
                          aria-label="ছবি ডাউনলোড (ZIP)"
                        >
                          {isRowExporting ? (
                            <Loader2 size={17} className="animate-spin" />
                          ) : (
                            <ImageDown size={17} />
                          )}
                        </button>
                        <button
                          onClick={() => handleEdit(product)}
                          className="rounded-lg p-2 text-blue-600 ring-1 ring-transparent transition hover:bg-blue-50 hover:ring-blue-100"
                          title="এডিট"
                          aria-label="এডিট"
                        >
                          <Edit size={17} />
                        </button>
                        <button
                          onClick={() => handleDelete(product.id)}
                          className="rounded-lg p-2 text-red-600 ring-1 ring-transparent transition hover:bg-red-50 hover:ring-red-100"
                          title="মুছুন"
                          aria-label="মুছুন"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {visibleProducts.length === 0 &&
          (products.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Package size={30} className="mx-auto text-gray-300" />
              <p className="mt-3 font-medium text-gray-700">এখনো কোনো পণ্য নেই</p>
              <p className="mt-1 text-sm text-gray-500">
                “নতুন পণ্য” চেপে প্রথম পণ্যটি যোগ করুন। কোনো ডেমো পণ্য নিজে থেকে আসে না।
              </p>
            </div>
          ) : (
            <div className="px-6 py-14 text-center">
              <Search size={28} className="mx-auto text-gray-300" />
              <p className="mt-3 font-medium text-gray-700">কোনো পণ্য মেলেনি</p>
              <p className="mt-1 text-sm text-gray-500">
                অন্য নাম, SKU বা ক্যাটাগরি দিয়ে খুঁজে দেখুন।
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 rounded-lg bg-[#EF4A23] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
              >
                সব ফিল্টার মুছুন
              </button>
            </div>
          ))}

        {visibleProducts.length > 0 && filtered.length > visibleProducts.length && (
          <div className="border-t border-gray-100 p-4 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:border-gray-900 hover:text-gray-900"
            >
              {`আরও ${Math.min(PAGE_SIZE, filtered.length - visibleProducts.length)}টি পণ্য দেখুন`}
            </button>
          </div>
        )}
      </div>

      {imageExport && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="image-export-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeImageExport()
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${
                    imageExport.status === 'done'
                      ? 'bg-emerald-50 text-emerald-600 ring-emerald-100'
                      : imageExport.status === 'error'
                        ? 'bg-red-50 text-red-600 ring-red-100'
                        : 'bg-orange-50 text-[#EF4A23] ring-orange-100'
                  }`}
                >
                  {imageExport.status === 'done' ? (
                    <CheckCircle2 size={20} />
                  ) : imageExport.status === 'error' ? (
                    <AlertTriangle size={20} />
                  ) : (
                    <ImageDown size={20} />
                  )}
                </span>
                <div className="min-w-0">
                  <h2 id="image-export-title" className="text-base font-semibold text-gray-900">
                    ছবির ZIP ডাউনলোড
                  </h2>
                  <p
                    className="mt-0.5 truncate text-xs text-gray-500"
                    title={
                      imageExport.singleProductName ||
                      `${imageExport.totalProducts.toLocaleString('en-US')}টি সিলেক্ট করা পণ্য`
                    }
                  >
                    {imageExport.singleProductName ? (
                      imageExport.singleProductName
                    ) : (
                      <>
                        <span>{imageExport.totalProducts.toLocaleString('en-US')}</span>{' '}
                        <span>টি সিলেক্ট করা পণ্য</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              {!exportRunning && (
                <button
                  type="button"
                  onClick={closeImageExport}
                  aria-label="বন্ধ করুন"
                  title="বন্ধ করুন"
                  className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                >
                  <X size={17} />
                </button>
              )}
            </div>

            <div className="space-y-4 px-5 py-5">
              {exportRunning && (
                <>
                  <p className="text-xs leading-relaxed text-gray-500">
                    শুধু ছবি ZIP হবে — কোনো CSV/JSON ফাইল নয়।
                  </p>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-gray-700">
                        {imageExport.phase === 'preparing'
                          ? 'প্রস্তুতি নেওয়া হচ্ছে…'
                          : imageExport.phase === 'packing'
                            ? 'ZIP তৈরি হচ্ছে…'
                            : 'ছবি আনা হচ্ছে…'}
                      </span>
                      {imageExport.totalImages > 0 && (
                        <span className="font-semibold text-gray-900">{exportPercent}%</span>
                      )}
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-gray-100">
                      {imageExport.phase === 'preparing' || imageExport.totalImages === 0 ? (
                        <div className="h-full w-1/3 animate-pulse rounded-full bg-[#EF4A23]" />
                      ) : (
                        <div
                          className="h-full rounded-full bg-[#EF4A23] transition-[width] duration-200"
                          style={{ width: `${Math.max(2, exportPercent)}%` }}
                        />
                      )}
                    </div>
                    {imageExport.totalImages > 0 && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-gray-500">
                        <span>
                          <span className="font-semibold text-gray-800">
                            {imageExport.processed.toLocaleString('en-US')}
                          </span>{' '}
                          / {imageExport.totalImages.toLocaleString('en-US')}{' '}
                          <span>ছবি আনা হয়েছে</span>
                        </span>
                        <span>{formatBytes(imageExport.bytes)}</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={cancelImageExport}
                    className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:border-gray-900 hover:text-gray-900"
                  >
                    বাতিল করুন
                  </button>
                </>
              )}

              {imageExport.status === 'done' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <CheckCircle2 size={17} className="shrink-0" />
                    <span>ZIP ডাউনলোড শুরু হয়েছে</span>
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-emerald-800">
                    <span className="font-semibold">
                      {imageExport.downloaded.toLocaleString('en-US')}
                    </span>{' '}
                    <span>টি ছবি ZIP হয়েছে</span>
                    {imageExport.failed > 0 && (
                      <>
                        <span> · </span>
                        <span>{imageExport.failed.toLocaleString('en-US')}</span>{' '}
                        <span>টি ছবি বাদ পড়েছে</span>
                      </>
                    )}
                  </p>
                </div>
              )}

              {imageExport.status === 'error' && (
                <div className="rounded-xl border border-red-200 bg-red-50/80 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-red-900">
                    <AlertTriangle size={17} className="shrink-0" />
                    <span>
                      {imageExport.failureKind === 'no_images'
                        ? 'কোনো ছবি ডাউনলোড করা যায়নি'
                        : 'ZIP তৈরি করা যায়নি'}
                    </span>
                  </p>
                  {imageExport.failureKind === 'no_images' && imageExport.totalImages > 0 && (
                    <p className="mt-1.5 text-xs leading-relaxed text-red-800">
                      <span>{imageExport.totalImages.toLocaleString('en-US')}</span>{' '}
                      <span>টি ছবির কোনোটি আনা যায়নি।</span>
                    </p>
                  )}
                </div>
              )}

              {imageExport.status === 'done' && imageExport.failed > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-900">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>কিছু ছবি আনা যায়নি</span>
                  </p>
                  <p className="mt-1 break-words">
                    <span className="font-medium">ব্যর্থ ছবি:</span>{' '}
                    <span>{failedProductNames.join(', ')}</span>
                  </p>
                </div>
              )}

              {imageExport.status !== 'running' && imageExport.emptyProducts.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-900">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>কিছু পণ্যে ছবি পাওয়া যায়নি</span>
                  </p>
                  <p className="mt-1 break-words">
                    <span>{imageExport.emptyProducts.map((item) => item.name).join(', ')}</span>
                  </p>
                </div>
              )}

              {imageExport.status !== 'running' && (
                <button
                  type="button"
                  onClick={closeImageExport}
                  className="w-full rounded-lg bg-[#EF4A23] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#d63a16]"
                >
                  {imageExport.status === 'done' ? 'ঠিক আছে' : 'বন্ধ করুন'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminProducts
