import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSettings, defaultHomeLayout } from '../../context/SettingsContext'
import {
  GripVertical,
  Eye,
  EyeOff,
  Edit2,
  Save,
  Trash2,
  AlertTriangle,
  PlusCircle,
  ArrowUp,
  ArrowDown,
  LayoutTemplate,
  RotateCcw,
} from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import ImageUpload from '../../components/admin/ImageUpload'
import PromoFitControl from '../../components/admin/PromoFitControl'
import PromoHeightControl from '../../components/admin/PromoHeightControl'
import {
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_ICON_BTN,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminPanel,
} from '../../components/admin/AdminUI'
import { getMergedCategories } from '../../utils/mergeCategories'
import { getFlashSaleStatus } from '../../utils/flashSale'
import { PROMO_FIT_DEFAULT, normalizePromoFit } from '../../../shared/promo-fit.js'

const sectionTypes = {
  hero: 'হিরো স্লাইডার + সাইড ব্যানার',
  trust: 'ট্রাস্ট স্ট্রিপ',
  categories: 'ক্যাটাগরি গ্রিড',
  flash: 'ফ্ল্যাশ সেল',
  productRow: 'পণ্যের সারি',
  brands: 'ব্র্যান্ড',
  promo: 'প্রমো ব্যানার',
  testimonials: 'কাস্টমার রিভিউ',
  cta: 'CTA স্ট্রিপ',
}

const filterLabels = {
  all: 'সব পণ্য',
  topSelling: 'সর্বাধিক বিক্রিত',
  featured: 'ফিচার্ড পণ্য',
  flash: 'ফ্ল্যাশ সেলে থাকা',
  organic: 'অর্গানিক ব্যাজ',
  category: 'নির্দিষ্ট ক্যাটাগরি',
}

// Kept in one place so both the Add and Edit modals offer the same choices.
const filterOptions = ['all', 'topSelling', 'featured', 'flash', 'organic', 'category']

const emptyAddForm = {
  type: 'productRow',
  title: '',
  titleBn: '',
  subtitle: '',
  subtitleBn: '',
  href: '/shop',
  linkLabel: '',
  linkLabelBn: '',
  filter: 'all',
  category: '',
  limit: 4,
}

const validateSection = (value) => {
  if (value.type === 'promo') return ''
  if (!String(value.title || '').trim() && !String(value.titleBn || '').trim()) {
    return 'শিরোনাম লিখুন'
  }
  if (
    value.type === 'productRow' &&
    value.filter === 'category' &&
    !String(value.category || '').trim()
  ) {
    return 'কোন ক্যাটাগরির পণ্য দেখাবে সেটি বেছে নিন'
  }
  return ''
}

// Shared field set for creating and editing a home section, so the two dialogs
// can never drift apart in validation or options.
const SectionFields = ({ value, onChange, categoryOptions, categoriesLoading, showType }) => {
  const patch = (updates) => onChange({ ...value, ...updates })
  return (
    <div className="space-y-4">
      {showType && (
        <div>
          <label className={ADMIN_LABEL_CLASS}>সেকশনের ধরন</label>
          <select
            value={value.type}
            onChange={(e) => patch({ type: e.target.value })}
            className={ADMIN_INPUT_CLASS}
          >
            <option value="productRow">পণ্যের সারি (Product Row)</option>
            <option value="categories">ক্যাটাগরি গ্রিড (Categories)</option>
            <option value="promo">প্রমো ব্যানার</option>
          </select>
          <p className="mt-1 text-xs text-gray-500">
            {value.type === 'promo'
              ? 'হোম পেজের প্রমো স্ট্রিপ সেকশন যোগ করবে।'
              : 'পণ্যের সারিতে বেছে নেওয়া ফিল্টার অনুযায়ী পণ্য দেখাবে।'}
          </p>
        </div>
      )}

      {value.type === 'promo' ? (
        <p className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2.5 text-xs leading-relaxed text-blue-800">
          প্রমো ব্যানার সেকশন হোম পেজে প্রমো ব্যানার দেখায়। সেকশন যোগ করার পর হোম লেআউটের
          “প্রমো ব্যানার” সারির পেন্সিল বাটন থেকে এই সেকশনের ছবি ও উচ্চতা আলাদাভাবে ঠিক করতে
          পারবেন।
        </p>
      ) : (
        <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={ADMIN_LABEL_CLASS}>শিরোনাম (ইংরেজি)</label>
          <input
            type="text"
            value={value.title || ''}
            onChange={(e) => patch({ title: e.target.value })}
            className={ADMIN_INPUT_CLASS}
            placeholder="e.g. Best Sellers"
          />
        </div>
        <div>
          <label className={ADMIN_LABEL_CLASS}>শিরোনাম (বাংলা)</label>
          <input
            type="text"
            value={value.titleBn || ''}
            onChange={(e) => patch({ titleBn: e.target.value })}
            className={ADMIN_INPUT_CLASS}
            placeholder="যেমন: সর্বাধিক বিক্রিত পণ্য"
          />
        </div>
        <div>
          <label className={ADMIN_LABEL_CLASS}>উপ-শিরোনাম (ইংরেজি)</label>
          <input
            type="text"
            value={value.subtitle || ''}
            onChange={(e) => patch({ subtitle: e.target.value })}
            className={ADMIN_INPUT_CLASS}
          />
        </div>
        <div>
          <label className={ADMIN_LABEL_CLASS}>উপ-শিরোনাম (বাংলা)</label>
          <input
            type="text"
            value={value.subtitleBn || ''}
            onChange={(e) => patch({ subtitleBn: e.target.value })}
            className={ADMIN_INPUT_CLASS}
          />
        </div>
      </div>

      {value.type === 'productRow' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={ADMIN_LABEL_CLASS}>কোন পণ্য দেখাবে</label>
            <select
              value={value.filter || 'all'}
              onChange={(e) => patch({ filter: e.target.value })}
              className={ADMIN_INPUT_CLASS}
            >
              {filterOptions.map((option) => (
                <option key={option} value={option}>
                  {filterLabels[option]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>সর্বোচ্চ কতটি পণ্য</label>
            <input
              type="number"
              min="1"
              max="20"
              value={value.limit ?? 4}
              onChange={(e) => patch({ limit: e.target.value })}
              className={ADMIN_INPUT_CLASS}
            />
          </div>
          {value.filter === 'category' && (
            <div className="sm:col-span-2">
              <label className={ADMIN_LABEL_CLASS}>ক্যাটাগরি</label>
              <select
                value={value.category || ''}
                onChange={(e) => patch({ category: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="">ক্যাটাগরি বেছে নিন</option>
                {value.category &&
                  !categoryOptions.some((option) => option.slug === value.category) && (
                    <option value={value.category}>{`${value.category} (আর নেই)`}</option>
                  )}
                {categoryOptions.map((option) => (
                  <option key={option.slug} value={option.slug}>
                    {option.label}
                  </option>
                ))}
              </select>
              {categoriesLoading ? (
                <p className="mt-1 text-xs text-gray-500">ক্যাটাগরি লোড হচ্ছে…</p>
              ) : value.category &&
                !categoryOptions.some((option) => option.slug === value.category) ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                  <AlertTriangle size={12} /> এই ক্যাটাগরিটি আর নেই — সারিটি খালি দেখাবে।
                </p>
              ) : (
                <p className="mt-1 text-xs text-gray-500">
                  শুধু এই ক্যাটাগরির পণ্যগুলো সারিতে দেখাবে।
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={ADMIN_LABEL_CLASS}>লিংক (href)</label>
          <input
            type="text"
            value={value.href || ''}
            onChange={(e) => patch({ href: e.target.value })}
            className={ADMIN_INPUT_CLASS}
            placeholder="/shop"
          />
        </div>
        <div>
          <label className={ADMIN_LABEL_CLASS}>লিংক লেবেল (ইংরেজি)</label>
          <input
            type="text"
            value={value.linkLabel || ''}
            onChange={(e) => patch({ linkLabel: e.target.value })}
            className={ADMIN_INPUT_CLASS}
            placeholder="খালি রাখলে ডিফল্ট দেখাবে"
          />
        </div>
      </div>
      <div>
        <label className={ADMIN_LABEL_CLASS}>লিংক লেবেল (বাংলা)</label>
        <input
          type="text"
          value={value.linkLabelBn || ''}
          onChange={(e) => patch({ linkLabelBn: e.target.value })}
          className={ADMIN_INPUT_CLASS}
          placeholder="খালি রাখলে বাংলা মোডে ইংরেজি লেবেল দেখাবে"
        />
      </div>
        </>
      )}
    </div>
  )
}

const AdminHomeLayout = () => {
  const {
    settings,
    saveSettingsNow,
    reorderHomeLayout,
    toggleHomeSection,
    updateHomeSection,
    removeHomeSection,
    updateHomeLayout,
    addHomeSection,
    addPromoBanner,
    updatePromoBanner,
    deletePromoBanner,
    updateSiteContent,
  } = useSettings()
  const navigate = useNavigate()
  const flashStatus = getFlashSaleStatus(settings.flashSale)
  const promoBanners = Array.isArray(settings.siteContent?.promoBanners)
    ? settings.siteContent.promoBanners
    : []
  const flashStatusLabels = {
    off: 'বন্ধ',
    upcoming: 'শুরু হবে',
    active: 'চলছে',
    ended: 'শেষ হয়েছে',
  }
  const layout = [...(settings.homeLayout || [])]
    .map((item, idx) => ({ order: idx, enabled: true, ...item }))
    .sort((a, b) => (a.order || 0) - (b.order || 0))
  const [draggedId, setDraggedId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [showAdd, setShowAdd] = useState(false)
  const [promoItemId, setPromoItemId] = useState(null)
  const [addPosition, setAddPosition] = useState('end')
  const [addForm, setAddForm] = useState(emptyAddForm)

  const promoItem = promoItemId ? layout.find((item) => item.id === promoItemId) : null
  const promoItemIsLegacy = promoItemId === 'promo'
  const promoItemBanners = promoItemIsLegacy
    ? promoBanners
    : Array.isArray(promoItem?.banners)
      ? promoItem.banners
      : []
  const promoItemHeight = promoItemIsLegacy
    ? Number(settings.siteContent?.promoHeight) || 240
    : Number(promoItem?.height) || Number(settings.siteContent?.promoHeight) || 240
  const promoItemFit = normalizePromoFit(
    promoItemIsLegacy
      ? settings.siteContent?.promoFit
      : promoItem?.fit ?? settings.siteContent?.promoFit ?? PROMO_FIT_DEFAULT
  )

  const promoCountFor = (item) =>
    item.id === 'promo'
      ? promoBanners.length
      : Array.isArray(item.banners)
        ? item.banners.length
        : 0

  const handlePromoAdd = () => {
    if (promoItemIsLegacy) {
      addPromoBanner({ image: '', href: '/shop', alt: '' })
    } else {
      updateHomeSection(promoItemId, {
        banners: [...promoItemBanners, { id: Date.now() + Math.random(), image: '', href: '/shop', alt: '' }],
      })
    }
    toast.success('প্রমো ব্যানার স্লট যোগ হয়েছে — ছবি আপলোড করুন, তারপর সেভ করুন')
  }

  const handlePromoUpdate = (id, updates) => {
    if (promoItemIsLegacy) {
      updatePromoBanner(id, updates)
    } else {
      updateHomeSection(promoItemId, {
        banners: promoItemBanners.map((banner) =>
          banner.id === id ? { ...banner, ...updates } : banner
        ),
      })
    }
  }

  const handlePromoDelete = (id) => {
    if (promoItemIsLegacy) {
      deletePromoBanner(id)
    } else {
      updateHomeSection(promoItemId, {
        banners: promoItemBanners.filter((banner) => banner.id !== id),
      })
    }
  }

  const setPromoItemHeight = (val) => {
    if (promoItemIsLegacy) {
      updateSiteContent({ promoHeight: val })
    } else {
      updateHomeSection(promoItemId, { height: val })
    }
  }

  const setPromoItemFit = (val) => {
    const fit = normalizePromoFit(val)
    if (promoItemIsLegacy) {
      updateSiteContent({ promoFit: fit })
    } else {
      updateHomeSection(promoItemId, { fit })
    }
  }

  const addPromoSectionAfter = (item) => {
    const isLegacy = item.id === 'promo'
    const source = isLegacy
      ? promoBanners
      : Array.isArray(item.banners)
        ? item.banners
        : []
    const height = isLegacy
      ? Number(settings.siteContent?.promoHeight) || 240
      : Number(item.height) || Number(settings.siteContent?.promoHeight) || 240
    const fit = normalizePromoFit(
      isLegacy
        ? settings.siteContent?.promoFit
        : item.fit ?? settings.siteContent?.promoFit ?? PROMO_FIT_DEFAULT
    )
    const idx = layout.findIndex((x) => x.id === item.id)
    addHomeSection(
      {
        type: 'promo',
        banners: source.map((banner) => ({ ...banner, id: Date.now() + Math.random() })),
        height,
        fit,
      },
      idx + 1
    )
    toast.success('নতুন প্রমো ব্যানার সেকশন যোগ হয়েছে — এটি আলাদাভাবে সেট করুন')
  }

  const categoryOptions = useMemo(() => {
    try {
      return getMergedCategories({ includeEmpty: true }).map((c) => ({
        slug: c.slug,
        label: c.name ? (c.name_bn && c.name_bn !== c.name ? `${c.name} / ${c.name_bn}` : c.name) : c.slug,
      }))
    } catch {
      return []
    }
  }, [settings.categories])
  const categorySlugs = useMemo(
    () => categoryOptions.map((option) => option.slug),
    [categoryOptions]
  )
  const formCategoryMissing =
    form.type === 'productRow' && form.category && !categorySlugs.includes(form.category)

  const handleDrop = (targetId) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null)
      return
    }
    const items = [...layout]
    const draggedIdx = items.findIndex((i) => i.id === draggedId)
    const targetIdx = items.findIndex((i) => i.id === targetId)
    if (draggedIdx < 0 || targetIdx < 0) {
      setDraggedId(null)
      return
    }
    const [removed] = items.splice(draggedIdx, 1)
    items.splice(targetIdx, 0, removed)
    reorderHomeLayout(items)
    setDraggedId(null)
    toast.success('সেকশনের ক্রম বদলানো হয়েছে — সেভ করতে ভুলবেন না')
  }

  const moveSection = (id, direction) => {
    const from = layout.findIndex((item) => item.id === id)
    const to = from + direction
    if (from < 0 || to < 0 || to >= layout.length) return
    const items = [...layout]
    const [moved] = items.splice(from, 1)
    items.splice(to, 0, moved)
    reorderHomeLayout(items)
  }

  const startEdit = (item) => {
    setEditing(item.id)
    setForm({ ...item, limit: item.limit ?? 4 })
  }

  const saveEdit = () => {
    const error = validateSection(form)
    if (error) {
      toast.error(error)
      return
    }
    const updates = {
      title: String(form.title || '').trim(),
      titleBn: String(form.titleBn || '').trim(),
      subtitle: String(form.subtitle || '').trim(),
      subtitleBn: String(form.subtitleBn || '').trim(),
      href: String(form.href || '').trim() || '/shop',
      linkLabel: String(form.linkLabel || '').trim(),
      linkLabelBn: String(form.linkLabelBn || '').trim(),
    }
    if (form.type === 'productRow') {
      updates.filter = form.filter || 'all'
      updates.limit = Math.max(1, Math.round(Number(form.limit) || 4))
      if (updates.filter === 'category') updates.category = form.category
      else delete updates.category
    }
    updateHomeSection(editing, updates)
    setEditing(null)
    toast.success('সেকশন আপডেট হয়েছে — সেভ করতে ভুলবেন না')
  }

  const handleRemove = (item) => {
    if (item.type !== 'productRow' && item.type !== 'categories') return
    if (
      !confirm(
        'এই সেকশনটি হোম পেজ থেকে মুছে ফেলবেন? পরে "সেকশন যোগ করুন" দিয়ে আবার যোগ করতে পারবেন।'
      )
    ) {
      return
    }
    removeHomeSection(item.id)
    toast.success('সেকশন মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
  }

  const openAdd = (position = 'end', type = 'productRow') => {
    setAddForm({ ...emptyAddForm, type })
    setAddPosition(position)
    setShowAdd(true)
  }

  const handleAddSubmit = (e) => {
    e.preventDefault()
    const error = validateSection(addForm)
    if (error) {
      toast.error(error)
      return
    }
    const title = addForm.title.trim() || addForm.titleBn.trim()

    const payload = {
      type: addForm.type,
      title,
      titleBn: addForm.titleBn.trim() || title,
      subtitle: addForm.subtitle.trim(),
      subtitleBn: addForm.subtitleBn.trim(),
      href: addForm.href.trim() || '/shop',
    }
    const linkLabel = addForm.linkLabel.trim()
    if (linkLabel) payload.linkLabel = linkLabel
    const linkLabelBn = addForm.linkLabelBn.trim()
    if (linkLabelBn) payload.linkLabelBn = linkLabelBn

    if (addForm.type === 'productRow') {
      payload.filter = addForm.filter
      payload.limit = Math.max(1, Math.round(Number(addForm.limit) || 4))
      if (addForm.filter === 'category') payload.category = addForm.category
    }

    let insertIndex = layout.length
    if (addPosition === 'start') {
      insertIndex = 0
    } else if (addPosition.startsWith('after:')) {
      const anchorId = addPosition.slice('after:'.length)
      const anchorIdx = layout.findIndex((item) => item.id === anchorId)
      if (anchorIdx >= 0) insertIndex = anchorIdx + 1
    }

    if (addForm.type === 'promo') {
      addHomeSection(
        {
          type: 'promo',
          banners: [],
          height: Number(settings.siteContent?.promoHeight) || 240,
          fit: normalizePromoFit(settings.siteContent?.promoFit),
        },
        insertIndex
      )
    } else {
      addHomeSection(payload, insertIndex)
    }
    toast.success('নতুন সেকশন হোম পেজে যোগ হয়েছে — সেভ করতে ভুলবেন না')
    setShowAdd(false)
    setAddForm(emptyAddForm)
    setAddPosition('end')
  }

  const editingItem = editing ? layout.find((item) => item.id === editing) : null

  return (
    <div>
      <AdminPageHeader
        icon={LayoutTemplate}
        title="হোম লেআউট"
        description="টেনে বা ↑ ↓ চেপে সাজান, দেখান/লুকান, এডিট করুন বা নতুন সেকশন যোগ করুন"
        actions={
          <>
            <button type="button" onClick={() => openAdd()} className={ADMIN_BTN_PRIMARY}>
              <PlusCircle size={17} /> সেকশন যোগ করুন
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  confirm(
                    'ডিফল্ট হোম লেআউট ফিরিয়ে আনবেন? এতে সব ডিফল্ট সেকশন ফিরে আসবে এবং কাস্টম পণ্যের সারি মুছে যাবে।'
                  )
                ) {
                  updateHomeLayout(defaultHomeLayout.map((item) => ({ ...item })))
                  toast.success('ডিফল্ট লেআউট ফিরিয়ে আনা হয়েছে — সেভ করতে ভুলবেন না')
                }
              }}
              className={ADMIN_BTN_SECONDARY}
            >
              <RotateCcw size={16} />
              ডিফল্ট লেআউট ফিরিয়ে আনুন
            </button>
          </>
        }
      />
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />

      <AdminPanel className="overflow-hidden">
        {layout.length > 0 ? (
          <div className="divide-y divide-gray-100">
            {layout.map((item, index) => (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDraggedId(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDragEnd={() => setDraggedId(null)}
                onDrop={() => handleDrop(item.id)}
                className={`flex items-center gap-3 p-3.5 transition sm:gap-4 sm:p-4 ${
                  draggedId === item.id ? 'bg-amber-50 opacity-60' : item.enabled ? 'bg-white' : 'bg-gray-50'
                }`}
              >
                <GripVertical
                  className="hidden shrink-0 cursor-move text-gray-400 sm:block"
                  size={18}
                  aria-hidden="true"
                />
                <div className="flex shrink-0 flex-col">
                  <button
                    type="button"
                    onClick={() => moveSection(item.id, -1)}
                    disabled={index === 0}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30"
                    title="উপরে নিন"
                    aria-label={`${sectionTypes[item.type] || item.type} উপরে নিন`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(item.id, 1)}
                    disabled={index === layout.length - 1}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30"
                    title="নিচে নামান"
                    aria-label={`${sectionTypes[item.type] || item.type} নিচে নামান`}
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-gray-900">
                      {sectionTypes[item.type] || item.type}
                    </h3>
                    {item.type === 'productRow' && item.title && (
                      <span className="min-w-0 truncate text-sm text-gray-500" data-no-i18n>
                        - {item.title}
                      </span>
                    )}
                    {item.type === 'productRow' && item.filter && item.filter !== 'all' && (
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                        {filterLabels[item.filter] || item.filter}
                      </span>
                    )}
                    {item.type === 'categories' && (
                      <span className="min-w-0 truncate text-sm text-gray-500" data-no-i18n>
                        - {item.title || 'ক্যাটাগরি'}
                      </span>
                    )}
                    {item.type === 'promo' && (
                      <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-[#EF4A23]">
                        {`${promoCountFor(item)}টি ব্যানার`}
                      </span>
                    )}
                    {item.enabled === false && (
                      <span className="rounded bg-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                        লুকানো
                      </span>
                    )}
                    {item.type === 'flash' && (
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          flashStatus === 'active'
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : flashStatus === 'upcoming'
                              ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                              : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {flashStatusLabels[flashStatus]}
                      </span>
                    )}
                    {item.type === 'productRow' &&
                      item.filter === 'category' &&
                      item.category &&
                      !categorySlugs.includes(item.category) && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                          <AlertTriangle size={11} /> {`ক্যাটাগরি "${item.category}" আর নেই`}
                        </span>
                      )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      toggleHomeSection(item.id)
                      toast.success(
                        item.enabled ? 'সেকশন লুকানো হয়েছে' : 'সেকশন দেখানো হয়েছে'
                      )
                    }}
                    className={`${ADMIN_ICON_BTN} hover:bg-gray-100`}
                    title={item.enabled ? 'লুকান' : 'দেখান'}
                    aria-label={item.enabled ? 'সেকশন লুকান' : 'সেকশন দেখান'}
                  >
                    {item.enabled ? (
                      <Eye size={17} className="text-emerald-600" />
                    ) : (
                      <EyeOff size={17} className="text-gray-400" />
                    )}
                  </button>
                  {item.type === 'flash' && (
                    <button
                      type="button"
                      onClick={() => navigate('/admin/flash-sale')}
                      className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                      title="ফ্ল্যাশ সেল সেটিংস"
                      aria-label="ফ্ল্যাশ সেল সেটিংস খুলুন"
                    >
                      <Edit2 size={16} />
                    </button>
                  )}
                  {item.type === 'promo' && (
                    <button
                      type="button"
                      onClick={() => setPromoItemId(item.id)}
                      className={`${ADMIN_ICON_BTN} hover:bg-orange-50 hover:text-[#EF4A23]`}
                      title="প্রমো ব্যানার ম্যানেজ করুন"
                      aria-label="প্রমো ব্যানার ম্যানেজ করুন"
                    >
                      <Edit2 size={16} />
                    </button>
                  )}
                  {item.type === 'promo' && (
                    <button
                      type="button"
                      onClick={() => addPromoSectionAfter(item)}
                      className={`${ADMIN_ICON_BTN} hover:bg-orange-50 hover:text-[#EF4A23]`}
                      title="এই জায়গায় আরেকটি প্রমো ব্যানার সেকশন যোগ করুন"
                      aria-label="এই জায়গায় আরেকটি প্রমো ব্যানার সেকশন যোগ করুন"
                    >
                      <PlusCircle size={16} />
                    </button>
                  )}
                  {(item.type === 'productRow' || item.type === 'categories') && (
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                      title="এডিট"
                      aria-label="সেকশন এডিট করুন"
                    >
                      <Edit2 size={16} />
                    </button>
                  )}
                  {(item.type === 'productRow' || item.type === 'categories') && (
                    <button
                      type="button"
                      onClick={() => handleRemove(item)}
                      className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                      title="সেকশন মুছুন"
                      aria-label="সেকশন মুছুন"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <AdminEmptyState
            icon={LayoutTemplate}
            title="সব সেকশন মুছে ফেলা হয়েছে"
            description="উপরের “ডিফল্ট লেআউট ফিরিয়ে আনুন” অথবা “সেকশন যোগ করুন” চাপুন।"
          />
        )}
      </AdminPanel>

      <AdminModal
        open={showAdd}
        onClose={() => {
          setShowAdd(false)
          setAddForm(emptyAddForm)
        }}
        icon={PlusCircle}
        title="নতুন সেকশন"
        subtitle="হোম পেজের নতুন সেকশনের তথ্য দিন"
        maxWidth="max-w-lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setShowAdd(false)
                setAddForm(emptyAddForm)
              }}
              className={ADMIN_BTN_SECONDARY}
            >
              বাতিল
            </button>
            <button type="submit" form="home-add-form" className={ADMIN_BTN_PRIMARY}>
              <PlusCircle size={17} /> যোগ করুন
            </button>
          </div>
        }
      >
        <form id="home-add-form" onSubmit={handleAddSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>কোথায় যোগ হবে</label>
            <select
              value={addPosition}
              onChange={(e) => setAddPosition(e.target.value)}
              className={ADMIN_INPUT_CLASS}
            >
              <option value="end">সবার শেষে</option>
              <option value="start">সবার আগে</option>
              {layout.map((item) => (
                <option key={item.id} value={`after:${item.id}`}>
                  {`${sectionTypes[item.type] || item.type}${
                    item.title ? ` (${item.title})` : ''
                  } - এর পরে`}
                </option>
              ))}
            </select>
          </div>
          <SectionFields
            value={addForm}
            onChange={setAddForm}
            categoryOptions={categoryOptions}
            showType
          />
        </form>
      </AdminModal>

      <AdminModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        icon={Edit2}
        title="সেকশন এডিট"
        subtitle={editingItem ? sectionTypes[editingItem.type] || editingItem.type : ''}
        maxWidth="max-w-lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setEditing(null)} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="button" onClick={saveEdit} className={ADMIN_BTN_PRIMARY}>
              <Save size={17} /> সেভ করুন
            </button>
          </div>
        }
      >
        <SectionFields
          value={form}
          onChange={setForm}
          categoryOptions={categoryOptions}
          showType={false}
        />
      </AdminModal>

      <AdminModal
        open={Boolean(promoItem)}
        onClose={() => setPromoItemId(null)}
        icon={Edit2}
        title="প্রমো ব্যানার"
        subtitle="এই সেকশনের ব্যানার, ফিট ও উচ্চতা আলাদাভাবে সেট করুন"
        maxWidth="max-w-2xl"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setPromoItemId(null)} className={ADMIN_BTN_SECONDARY}>
              বন্ধ করুন
            </button>
            <button
              type="button"
              onClick={() => {
                saveSettingsNow()
                toast.success('প্রমো ব্যানার সেভ হয়েছে')
                setPromoItemId(null)
              }}
              className={ADMIN_BTN_PRIMARY}
            >
              <Save size={17} /> সেভ করুন
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <PromoFitControl value={promoItemFit} onChange={setPromoItemFit} />
          <PromoHeightControl
            value={promoItemHeight}
            onChange={setPromoItemHeight}
            disabled={promoItemFit === 'auto'}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-gray-500">
              ছবি সর্বোচ্চ ১৬০০ px চওড়া পর্যন্ত, অনুপাত ঠিক রেখে অটো রিসাইজ হয়ে সেভ হবে।
            </p>
            <button
              type="button"
              onClick={handlePromoAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
            >
              <PlusCircle size={15} /> প্রমো ব্যানার যোগ করুন
            </button>
          </div>
          {promoItemBanners.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-sm text-gray-500">
              কোনো প্রমো ব্যানার নেই। উপরে “প্রমো ব্যানার যোগ করুন” চাপুন।
            </p>
          ) : (
            <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
              {promoItemBanners.map((banner) => (
                <div
                  key={banner.id}
                  className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/40 p-3.5"
                >
                  <ImageUpload
                    label="প্রমো ব্যানারের ছবি"
                    value={banner.image}
                    onChange={(val) => handlePromoUpdate(banner.id, { image: val })}
                    maxWidth={1600}
                    maxHeight={800}
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={banner.href || ''}
                      onChange={(e) => handlePromoUpdate(banner.id, { href: e.target.value })}
                      className={ADMIN_INPUT_CLASS}
                      placeholder="লিংক (যেমন /shop)"
                      aria-label="প্রমো ব্যানারের লিংক"
                    />
                    <input
                      type="text"
                      value={banner.alt || ''}
                      onChange={(e) => handlePromoUpdate(banner.id, { alt: e.target.value })}
                      className={ADMIN_INPUT_CLASS}
                      placeholder="Alt টেক্সট"
                      aria-label="প্রমো ব্যানারের Alt টেক্সট"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('এই প্রমো ব্যানারটি মুছে ফেলবেন?')) {
                        handlePromoDelete(banner.id)
                        toast.success('প্রমো ব্যানার মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                  >
                    <Trash2 size={14} /> ব্যানার মুছুন
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </AdminModal>
    </div>
  )
}

export default AdminHomeLayout
