import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Plus,
  Edit2,
  Trash2,
  X,
  GripVertical,
  ArrowUp,
  ArrowDown,
  LayoutGrid,
  Search,
} from 'lucide-react'
import toast from 'react-hot-toast'
import ImageUpload from '../../components/admin/ImageUpload'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import {
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_ICON_BTN,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  ADMIN_TABLE_HEAD_ROW,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminPanel,
} from '../../components/admin/AdminUI'
import { getMergedCategories, runCategoryMigration } from '../../utils/mergeCategories'
import { commitStaged, hasStaged, stageStore } from '../../services/store'
import { useProducts } from '../../context/ProductsContext'

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Subcategory names may be typed in Bangla. Keep non-Latin letters instead of
// reducing the slug to an empty string.
const subSlug = (value) =>
  slugify(value) || String(value || '').trim().toLowerCase().replace(/\s+/g, '-')

const emptyForm = { name: '', name_bn: '', slug: '', subcategories: '', image: '', subcategoryList: [] }

// "Rice Cooker / Rice Cooker" is not useful. Show the Bangla name only when it
// really is a different translation.
const subLabel = (sub) => {
  const name = sub.name || sub.slug || ''
  const bn = sub.name_bn || ''
  return bn && bn !== name ? `${name} / ${bn}` : name
}

// Show exactly the synced list. Bundled demo categories are only used when
// nothing has ever been saved, so they can never come back after a delete.
const readCategories = () => {
  runCategoryMigration()
  try {
    return getMergedCategories({ includeEmpty: true })
  } catch {
    return []
  }
}

const AdminCategories = () => {
  const { products } = useProducts()
  const [categories, setCategories] = useState(readCategories)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [query, setQuery] = useState('')
  const [showQuickAdd, setShowQuickAdd] = useState(false)

  const [newSub, setNewSub] = useState({ name: '', name_bn: '' })
  const [draggedSlug, setDraggedSlug] = useState(null)

  // Pick up cloud sync, "discard", and edits made in another admin tab. An
  // unsaved draft is never overwritten by a background refresh.
  useEffect(() => {
    const reload = (event) => {
      const keys = event?.detail
      if (Array.isArray(keys) && keys.length > 0 && !keys.includes('categories')) return
      // Never overwrite an unsaved draft. Discard clears the staged value before
      // firing gb:remote, so this guard still lets a discard reload the list.
      if (hasStaged('categories')) return
      setCategories(readCategories())
    }
    window.addEventListener('gb:remote', reload)
    window.addEventListener('storage', reload)
    window.addEventListener('focus', reload)
    return () => {
      window.removeEventListener('gb:remote', reload)
      window.removeEventListener('storage', reload)
      window.removeEventListener('focus', reload)
    }
  }, [])

  const saveCategories = () => {
    const ok = commitStaged('categories')
    if (ok) {
      // Refresh the navbar/footer/home category lists in this tab right away.
      window.dispatchEvent(new CustomEvent('gb:remote', { detail: ['categories'] }))
      window.dispatchEvent(new Event('storage'))
    }
    return ok
  }

  // Order is the array order itself, so a reorder is just another draft that
  // goes live with the same Save button.
  const persistOrder = (updated) => {
    setCategories(updated)
    stageStore('categories', updated)
  }

  const handleDrop = (targetSlug) => {
    if (!draggedSlug || draggedSlug === targetSlug) {
      setDraggedSlug(null)
      return
    }
    const from = categories.findIndex((c) => c.slug === draggedSlug)
    const to = categories.findIndex((c) => c.slug === targetSlug)
    if (from < 0 || to < 0) {
      setDraggedSlug(null)
      return
    }
    const updated = [...categories]
    const [moved] = updated.splice(from, 1)
    updated.splice(to, 0, moved)
    persistOrder(updated)
    setDraggedSlug(null)
  }

  const moveCategory = (slug, direction) => {
    const from = categories.findIndex((c) => c.slug === slug)
    const to = from + direction
    if (from < 0 || to < 0 || to >= categories.length) return
    const updated = [...categories]
    const [moved] = updated.splice(from, 1)
    updated.splice(to, 0, moved)
    persistOrder(updated)
  }

  const addSubcategory = () => {
    const name = newSub.name.trim()
    if (!name) return
    setForm((prev) => {
      const subcategoryList = [
        ...(prev.subcategoryList || []),
        { slug: subSlug(name), name, name_bn: newSub.name_bn.trim() },
      ]
      return {
        ...prev,
        subcategoryList,
        subcategories: subcategoryList.map((sub) => sub.name).join(', '),
      }
    })
    setNewSub({ name: '', name_bn: '' })
  }

  const removeSubcategory = (idx) => {
    setForm((prev) => {
      const subcategoryList = (prev.subcategoryList || []).filter((_, i) => i !== idx)
      return {
        ...prev,
        subcategoryList,
        subcategories: subcategoryList.map((sub) => sub.name).join(', '),
      }
    })
  }

  // The comma field and the bilingual chip list must never disagree. Typing in
  // the field rebuilds the chip list (keeping existing Bangla names), so a
  // quick edit is always the value that gets saved.
  const handleQuickSubsChange = (value) => {
    setForm((prev) => {
      const existing = prev.subcategoryList || []
      const byName = new Map(existing.map((sub) => [String(sub.name).toLowerCase(), sub]))
      const subcategoryList = value
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => {
          const match = byName.get(name.toLowerCase())
          if (match) return match
          return (
            existing.find((sub) => sub.slug === subSlug(name)) || {
              slug: subSlug(name),
              name,
              // No Bangla name was typed; the storefront falls back to the
              // English name instead of duplicating it.
              name_bn: '',
            }
          )
        })
      return { ...prev, subcategories: value, subcategoryList }
    })
  }

  const closeModal = () => {
    setShowModal(false)
    setEditing(null)
    setForm(emptyForm)
    setNewSub({ name: '', name_bn: '' })
    setShowQuickAdd(false)
  }

  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm)
    setNewSub({ name: '', name_bn: '' })
    setShowQuickAdd(false)
    setShowModal(true)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) {
      toast.error('ক্যাটাগরির নাম দিতে হবে')
      return
    }
    // Slugs are the key products use. A duplicate would make products vanish
    // from every category page, so refuse it.
    const slug = editing ? form.slug : slugify(form.slug || name)
    if (!slug) {
      toast.error('URL স্লাগ তৈরি করা যায়নি — ইংরেজি অক্ষর ব্যবহার করুন')
      return
    }
    const duplicate = categories.some(
      (c) => c.slug === slug && (!editing || c.slug !== editing.slug)
    )
    if (duplicate) {
      toast.error('আরেকটি ক্যাটাগরি ইতিমধ্যে এই URL স্লাগ ব্যবহার করছে')
      return
    }
    const subs =
      form.subcategoryList && form.subcategoryList.length > 0
        ? form.subcategoryList.map((s) => (typeof s === 'string' ? s : s.slug || s.name))
        : form.subcategories
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
    const subList =
      form.subcategoryList && form.subcategoryList.length > 0
        ? form.subcategoryList.map((s) => {
            if (typeof s === 'string') return { slug: subSlug(s), name: s, name_bn: '' }
            const subName = s.name || s.slug || ''
            // Clean old rows where name_bn was filled with the English name.
            const name_bn = s.name_bn && s.name_bn !== subName ? s.name_bn : ''
            return { ...s, slug: s.slug || subSlug(subName), name: subName, name_bn }
          })
        : subs.map((s) => ({ slug: subSlug(s), name: s, name_bn: '' }))
    let updated
    if (editing) {
      updated = categories.map((c) =>
        c.slug === editing.slug
          ? {
              ...c,
              name,
              name_bn: form.name_bn,
              slug,
              subcategories: subs,
              subcategoryList: subList,
              // Older rows stored their sub-categories as "children"; keep the
              // two shapes identical so an edit is never ignored on merge.
              children: subList,
              image: form.image,
            }
          : c
      )
    } else {
      updated = [
        ...categories,
        {
          id: Date.now(),
          name,
          name_bn: form.name_bn,
          slug,
          subcategories: subs,
          subcategoryList: subList,
          children: subList,
          image: form.image,
          enabled: true,
        },
      ]
    }
    setCategories(updated)
    // Nothing is published yet: the change waits for the explicit Save button.
    stageStore('categories', updated)
    toast.success(
      editing
        ? 'ক্যাটাগরি আপডেট হয়েছে — সেভ করতে ভুলবেন না'
        : 'ক্যাটাগরি যোগ হয়েছে — সেভ করতে ভুলবেন না'
    )
    closeModal()
  }

  const handleEdit = (cat) => {
    setEditing(cat)
    const source =
      Array.isArray(cat.subcategoryList) && cat.subcategoryList.length > 0
        ? cat.subcategoryList
        : Array.isArray(cat.children) && cat.children.length > 0
          ? cat.children
          : Array.isArray(cat.subcategories)
            ? cat.subcategories
            : []
    const subList = source
      .filter(Boolean)
      .map((s) =>
        typeof s === 'string'
          ? { slug: subSlug(s), name: s, name_bn: s }
          : {
              slug: s.slug || subSlug(s.name),
              name: s.name || s.slug || '',
              name_bn: s.name_bn || '',
            }
      )
    setForm({
      name: cat.name,
      name_bn: cat.name_bn || '',
      slug: cat.slug,
      // Show the names (not slugs) in the quick-add field.
      subcategories: subList.map((s) => s.name).join(', '),
      image: cat.image || '',
      subcategoryList: subList,
    })
    setNewSub({ name: '', name_bn: '' })
    setShowQuickAdd(false)
    setShowModal(true)
  }

  const handleDelete = (slug) => {
    const cat = categories.find((c) => c.slug === slug)
    if (!cat) return
    const used = products.filter((p) => p.category === cat.slug).length
    if (used > 0) {
      toast.error(
        `${used}টি পণ্য এখনো এই ক্যাটাগরি ব্যবহার করছে। আগে সেগুলো অন্য ক্যাটাগরিতে সরান।`
      )
      return
    }
    if (!confirm(`ক্যাটাগরি "${cat.name}" মুছে ফেলবেন?`)) return
    const updated = categories.filter((c) => c.slug !== slug)
    setCategories(updated)
    // Deletion is also a draft until the Save button is pressed.
    stageStore('categories', updated)
    toast.success('ক্যাটাগরি মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return categories
      .map((cat, idx) => ({ cat, idx }))
      .filter(({ cat }) => {
        if (!needle) return true
        return [cat.name, cat.name_bn, cat.slug, cat.subcategories]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle))
      })
  }, [categories, query])

  return (
    <div>
      <AdminPageHeader
        icon={LayoutGrid}
        title="ক্যাটাগরি"
        description="পণ্যের ক্যাটাগরি পরিচালনা করুন। সারি টেনে বা ↑ ↓ চেপে ক্রম বদলান, তারপর সেভ বাটনে চাপুন। এই ক্রমেই মেনু ও হোম পেজে দেখাবে।"
        actions={
          <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
            <Plus size={18} /> নতুন ক্যাটাগরি
          </button>
        }
      />
      <AdminSaveBar onSave={saveCategories} keys={['categories']} />

      <AdminPanel className="overflow-hidden">
        {categories.length > 0 && (
          <div className="border-b border-gray-100 p-4">
            <div className="relative w-full sm:max-w-sm">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ক্যাটাগরি খুঁজুন…"
                aria-label="ক্যাটাগরি খুঁজুন"
                className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="সার্চ মুছুন"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">ক্রম</th>
                  <th className="px-5 py-3">আইকন</th>
                  <th className="px-5 py-3">নাম (ইংরেজি)</th>
                  <th className="px-5 py-3">নাম (বাংলা)</th>
                  <th className="px-5 py-3">URL স্লাগ</th>
                  <th className="px-5 py-3">উপ-ক্যাটাগরি</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(({ cat, idx: index }) => (
                  <tr
                    key={cat.slug}
                    draggable={!query.trim()}
                    onDragStart={() => setDraggedSlug(cat.slug)}
                    onDragOver={(e) => e.preventDefault()}
                    onDragEnd={() => setDraggedSlug(null)}
                    onDrop={() => handleDrop(cat.slug)}
                    className={`align-top transition ${
                      draggedSlug === cat.slug ? 'bg-amber-50 opacity-60' : 'hover:bg-orange-50/30'
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <GripVertical
                          size={16}
                          className="cursor-move text-gray-400"
                          aria-hidden="true"
                        />
                        <span className="w-4 text-xs font-semibold text-gray-500">{index + 1}</span>
                        <div className="flex flex-col">
                          <button
                            type="button"
                            onClick={() => moveCategory(cat.slug, -1)}
                            disabled={query.trim() !== '' || index === 0}
                            className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30"
                            title="উপরে নিন"
                            aria-label={`${cat.name} উপরে নিন`}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveCategory(cat.slug, 1)}
                            disabled={
                              query.trim() !== '' || index === categories.length - 1
                            }
                            className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30"
                            title="নিচে নামান"
                            aria-label={`${cat.name} নিচে নামান`}
                          >
                            <ArrowDown size={13} />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {cat.image ? (
                        <img
                          src={cat.image}
                          alt={cat.name}
                          className="h-10 w-10 rounded-lg border border-gray-100 bg-white object-contain p-1"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-50 text-gray-400 ring-1 ring-gray-200">
                          <LayoutGrid size={16} />
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-gray-900" data-no-i18n>
                      {cat.name}
                    </td>
                    <td className="px-5 py-3.5 text-gray-500" data-no-i18n>
                      {cat.name_bn || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-gray-500" data-no-i18n>
                      {cat.slug}
                    </td>
                    <td className="max-w-[16rem] px-5 py-3.5 text-xs leading-relaxed text-gray-500" data-no-i18n>
                      {(() => {
                        const list =
                          Array.isArray(cat.subcategoryList) && cat.subcategoryList.length > 0
                            ? cat.subcategoryList
                            : Array.isArray(cat.children) && cat.children.length > 0
                              ? cat.children
                              : Array.isArray(cat.subcategories)
                                ? cat.subcategories
                                : []
                        const labels = list
                          .map((s) => (typeof s === 'string' ? s : subLabel(s)))
                          .filter(Boolean)
                        return labels.length ? labels.join(', ') : '—'
                      })()}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(cat)}
                          className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                          title="এডিট"
                          aria-label={`${cat.name} এডিট করুন`}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(cat.slug)}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                          title="মুছুন"
                          aria-label={`${cat.name} মুছুন`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : categories.length === 0 ? (
          <AdminEmptyState
            icon={LayoutGrid}
            title="এখনো কোনো ক্যাটাগরি নেই"
            description="“নতুন ক্যাটাগরি” চেপে প্রথম ক্যাটাগরি তৈরি করুন।"
            action={
              <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
                <Plus size={17} />
                নতুন ক্যাটাগরি
              </button>
            }
          />
        ) : (
          <AdminEmptyState
            icon={Search}
            title="কোনো ক্যাটাগরি মেলেনি"
            description="অন্য শব্দ দিয়ে খুঁজে দেখুন।"
            action={
              <button
                type="button"
                onClick={() => setQuery('')}
                className="rounded-lg bg-[#EF4A23] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
              >
                সার্চ মুছুন
              </button>
            }
          />
        )}
      </AdminPanel>

      <AdminModal
        open={showModal}
        onClose={closeModal}
        icon={LayoutGrid}
        title={editing ? 'ক্যাটাগরি এডিট' : 'নতুন ক্যাটাগরি'}
        subtitle="নাম, স্লাগ, আইকন ও উপ-ক্যাটাগরি ঠিক করুন"
        maxWidth="max-w-lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="category-form" className={ADMIN_BTN_PRIMARY}>
              {editing ? 'আপডেট করুন' : 'যোগ করুন'}
            </button>
          </div>
        }
      >
        <form id="category-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>ক্যাটাগরির নাম (ইংরেজি)</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>ক্যাটাগরির নাম (বাংলা)</label>
            <input
              type="text"
              value={form.name_bn || ''}
              onChange={(e) => setForm({ ...form, name_bn: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              placeholder="বাংলা নাম"
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>URL স্লাগ</label>
            <input
              type="text"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              className={`${ADMIN_INPUT_CLASS} ${
                editing ? 'cursor-not-allowed bg-gray-50 text-gray-500' : ''
              }`}
              placeholder="নাম থেকে নিজে থেকে তৈরি হবে"
              readOnly={Boolean(editing)}
            />
            <p className="mt-1 text-xs leading-relaxed text-gray-500">
              {editing
                ? 'এডিটের সময় URL স্লাগ বদলানো যায় না, কারণ পণ্য ও লিংক এটির উপর নির্ভর করে। বদলাতে হলে নতুন ক্যাটাগরি তৈরি করুন।'
                : `/collections/${form.slug || slugify(form.name) || 'category-name'}`}
            </p>
          </div>
          <ImageUpload
            label="ক্যাটাগরির আইকন/ছবি"
            value={form.image || ''}
            onChange={(val) => setForm({ ...form, image: val })}
            width={400}
            height={400}
            fit="contain"
          />
          <div>
            <label className={ADMIN_LABEL_CLASS}>উপ-ক্যাটাগরি</label>
            {(form.subcategoryList || []).length > 0 && (
              <div className="mb-2 space-y-2">
                {(form.subcategoryList || []).map((sub, idx) => (
                  <div
                    key={`${sub.slug || sub.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-800">{sub.name}</p>
                      {sub.name_bn && sub.name_bn !== sub.name && (
                        <p className="truncate text-xs text-gray-500">{sub.name_bn}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSubcategory(idx)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-600 transition hover:bg-red-50"
                      title="মুছুন"
                      aria-label={`${sub.name} মুছুন`}
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={newSub.name}
                onChange={(e) => setNewSub({ ...newSub, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  addSubcategory()
                }}
                className={ADMIN_INPUT_CLASS}
                placeholder="উপ-ক্যাটাগরি (ইংরেজি)"
              />
              <input
                type="text"
                value={newSub.name_bn}
                onChange={(e) => setNewSub({ ...newSub, name_bn: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  addSubcategory()
                }}
                className={ADMIN_INPUT_CLASS}
                placeholder="উপ-ক্যাটাগরি (বাংলা)"
              />
            </div>
            <button
              type="button"
              onClick={addSubcategory}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
            >
              <Plus size={14} /> উপ-ক্যাটাগরি যোগ করুন
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowQuickAdd((prev) => !prev)}
              className="text-xs font-medium text-gray-500 underline-offset-2 transition hover:text-gray-900 hover:underline"
            >
              {showQuickAdd ? 'দ্রুত যোগ লুকান' : 'কমা দিয়ে একসাথে অনেকগুলো যোগ করুন'}
            </button>
            {showQuickAdd && (
              <div className="mt-2">
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  দ্রুত যোগ (কমা দিয়ে আলাদা)
                </label>
                <input
                  type="text"
                  value={form.subcategories}
                  onChange={(e) => handleQuickSubsChange(e.target.value)}
                  className={ADMIN_INPUT_CLASS}
                  placeholder="vase, gift box, wall clock"
                />
              </div>
            )}
          </div>

          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
            এই পরিবর্তন এখনই লাইভ হবে না — পেজের সেভ বাটনে চাপলে লাইভ হবে।
          </p>
        </form>
      </AdminModal>
    </div>
  )
}

export default AdminCategories
