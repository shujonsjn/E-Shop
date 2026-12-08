import { useEffect, useState } from 'react'
import { Plus, Edit2, Trash2, X, GripVertical, ArrowUp, ArrowDown } from 'lucide-react'
import toast from 'react-hot-toast'
import ImageUpload from '../../components/admin/ImageUpload'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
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
    const subs = form.subcategoryList && form.subcategoryList.length > 0
      ? form.subcategoryList.map((s) => (typeof s === 'string' ? s : s.slug || s.name))
      : form.subcategories.split(',').map((s) => s.trim()).filter(Boolean)
    const subList = form.subcategoryList && form.subcategoryList.length > 0
      ? form.subcategoryList.map((s) => {
          if (typeof s === 'string') return { slug: subSlug(s), name: s, name_bn: '' }
          const name = s.name || s.slug || ''
          // Clean old rows where name_bn was filled with the English name.
          const name_bn = s.name_bn && s.name_bn !== name ? s.name_bn : ''
          return { ...s, slug: s.slug || subSlug(name), name, name_bn }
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
      updated = [...categories, { id: Date.now(), name, name_bn: form.name_bn, slug, subcategories: subs, subcategoryList: subList, children: subList, image: form.image, enabled: true }]
    }
    setCategories(updated)
    // Nothing is published yet: the change waits for the explicit Save button.
    stageStore('categories', updated)
    setShowModal(false)
    setEditing(null)
    setForm(emptyForm)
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
          : { slug: s.slug || subSlug(s.name), name: s.name || s.slug || '', name_bn: s.name_bn || '' }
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
  }

  return (
    <div>
      <AdminSaveBar onSave={saveCategories} keys={['categories']} />
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ক্যাটাগরি</h1>
          <p className="text-gray-500 mt-1">পণ্যের ক্যাটাগরি পরিচালনা করুন</p>
          <p className="mt-1 text-xs text-gray-500">
            সারি টেনে বা ↑ ↓ চেপে ক্রম বদলান, তারপর উপরের সেভ বাটনে চাপুন। এই ক্রমেই মেনু ও হোম পেজে দেখাবে।
          </p>
        </div>
        <button onClick={() => { setEditing(null); setForm(emptyForm); setShowModal(true) }} className="flex items-center gap-2 bg-[#EF4A23] text-white px-4 py-2 rounded-lg hover:bg-[#d63a16]">
          <Plus size={18} /> নতুন ক্যাটাগরি
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-3 py-3 text-left text-xs font-medium text-gray-500 uppercase">ক্রম</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">আইকন</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">নাম (ইংরেজি)</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">নাম (বাংলা)</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">URL স্লাগ</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">উপ-ক্যাটাগরি</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">কাজ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {categories.map((cat, index) => (
              <tr
                key={cat.slug}
                draggable
                onDragStart={() => setDraggedSlug(cat.slug)}
                onDragOver={(e) => e.preventDefault()}
                onDragEnd={() => setDraggedSlug(null)}
                onDrop={() => handleDrop(cat.slug)}
                className={`transition ${draggedSlug === cat.slug ? 'bg-amber-50 opacity-60' : 'bg-white'}`}
              >
                <td className="px-3 py-4">
                  <div className="flex items-center gap-1">
                    <GripVertical
                      size={18}
                      className="cursor-move text-gray-400"
                      title="টেনে উপরে/নিচে সরান"
                    />
                    <span className="w-4 text-xs font-semibold text-gray-500">{index + 1}</span>
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => moveCategory(cat.slug, -1)}
                        disabled={index === 0}
                        className="text-gray-500 transition hover:text-brand disabled:cursor-not-allowed disabled:opacity-30"
                        title="উপরে নিন"
                        aria-label={`${cat.name} উপরে নিন`}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCategory(cat.slug, 1)}
                        disabled={index === categories.length - 1}
                        className="text-gray-500 transition hover:text-brand disabled:cursor-not-allowed disabled:opacity-30"
                        title="নিচে নামান"
                        aria-label={`${cat.name} নিচে নামান`}
                      >
                        <ArrowDown size={14} />
                      </button>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  {cat.image ? <img src={cat.image} alt={cat.name} className="h-10 w-10 object-contain" /> : <div className="h-10 w-10 bg-gray-100 rounded-full" />}
                </td>
                <td className="px-6 py-4 font-medium text-gray-900">{cat.name}</td>
                <td className="px-6 py-4 text-gray-500">{cat.name_bn || '-'}</td>
                <td className="px-6 py-4 text-gray-500">{cat.slug}</td>
                <td className="px-6 py-4 text-gray-500">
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
                    return labels.length ? labels.join(', ') : '-'
                  })()}
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2">
                    <button onClick={() => handleEdit(cat)} className="text-blue-600 hover:text-blue-800" title="এডিট"><Edit2 size={18} /></button>
                    <button onClick={() => handleDelete(cat.slug)} className="text-red-600 hover:text-red-800" title="মুছুন"><Trash2 size={18} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {categories.length === 0 && (
          <div className="py-12 text-center">
            <p className="text-gray-700 font-medium">এখনো কোনো ক্যাটাগরি নেই</p>
            <p className="mt-1 text-sm text-gray-500">“নতুন ক্যাটাগরি” চেপে প্রথম ক্যাটাগরি তৈরি করুন।</p>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold mb-4">{editing ? 'ক্যাটাগরি এডিট' : 'নতুন ক্যাটাগরি'}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">ক্যাটাগরির নাম (ইংরেজি)</label>
                <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border rounded" required />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">ক্যাটাগরির নাম (বাংলা)</label>
                <input type="text" value={form.name_bn || ''} onChange={(e) => setForm({ ...form, name_bn: e.target.value })} className="w-full px-3 py-2 border rounded" placeholder="বাংলা নাম" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">URL স্লাগ</label>
                <input
                  type="text"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  className={`w-full px-3 py-2 border rounded ${editing ? 'bg-gray-100 text-gray-500' : ''}`}
                  placeholder="নাম থেকে নিজে থেকে তৈরি হবে"
                  readOnly={Boolean(editing)}
                  required={Boolean(editing)}
                />
                <p className="text-xs text-gray-500 mt-1">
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
                <label className="block text-sm font-medium mb-1">উপ-ক্যাটাগরি</label>
                <div className="space-y-2 mb-2">
                  {(form.subcategoryList || []).map((sub, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                      <div>
                        <p className="text-sm font-medium">{sub.name}</p>
                        {sub.name_bn && sub.name_bn !== sub.name && (
                          <p className="text-xs text-gray-500">{sub.name_bn}</p>
                        )}
                      </div>
                      <button type="button" onClick={() => removeSubcategory(idx)} className="text-red-600" title="মুছুন"><X size={16} /></button>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newSub.name}
                    onChange={(e) => setNewSub({ ...newSub, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      e.preventDefault()
                      addSubcategory()
                    }}
                    className="px-2 py-1 border rounded text-sm"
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
                    className="px-2 py-1 border rounded text-sm"
                    placeholder="উপ-ক্যাটাগরি (বাংলা)"
                  />
                </div>
                <button type="button" onClick={addSubcategory} className="mt-2 text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1"><Plus size={14} /> উপ-ক্যাটাগরি যোগ করুন</button>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">দ্রুত যোগ (কমা দিয়ে আলাদা)</label>
                <input type="text" value={form.subcategories} onChange={(e) => handleQuickSubsChange(e.target.value)} className="w-full px-3 py-2 border rounded" placeholder="vase, gift box, wall clock" />
              </div>
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                পেজের উপরের সেভ বাটনে চাপলে পরিবর্তন লাইভ হবে।
              </p>
              <div className="flex gap-2">
                <button type="submit" className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700">ঠিক আছে</button>
                <button type="button" onClick={() => { setShowModal(false); setEditing(null); setForm(emptyForm) }} className="flex-1 bg-gray-300 py-2 rounded hover:bg-gray-400">বাতিল</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminCategories
