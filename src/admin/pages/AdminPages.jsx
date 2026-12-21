import { useEffect, useState } from 'react'
import { Plus, Edit2, Trash2, Save, RotateCcw, FileText } from 'lucide-react'
import { pages as defaultPages } from '../../data/pages'
import toast from 'react-hot-toast'
import { saveStore } from '../../services/store'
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

const STORAGE_KEY = 'gb_admin_pages'

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const emptyForm = {
  slug: '',
  title: '',
  title_bn: '',
  subtitle: '',
  subtitle_bn: '',
  sections: [],
}

const cleanSections = (sections) =>
  (Array.isArray(sections) ? sections : []).map((section) => {
    const { _key, ...rest } = section || {}
    return {
      ...rest,
      body: (Array.isArray(rest.body) ? rest.body : String(rest.body || '').split('\n')).filter(
        (line) => String(line).trim()
      ),
      body_bn: (
        Array.isArray(rest.body_bn) ? rest.body_bn : String(rest.body_bn || '').split('\n')
      ).filter((line) => String(line).trim()),
      bullets: (
        Array.isArray(rest.bullets) ? rest.bullets : String(rest.bullets || '').split('\n')
      ).filter((line) => String(line).trim()),
      bullets_bn: (
        Array.isArray(rest.bullets_bn) ? rest.bullets_bn : String(rest.bullets_bn || '').split('\n')
      ).filter((line) => String(line).trim()),
    }
  })

const newSection = () => ({
  _key: `section-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  heading: '',
  heading_bn: '',
  body: [''],
  body_bn: [''],
  bullets: [''],
  bullets_bn: [''],
})

const linesOf = (value) =>
  Array.isArray(value) ? value.join('\n') : typeof value === 'string' ? value : ''

const AdminPages = () => {
  const [pages, setPages] = useState([])
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [snapshot, setSnapshot] = useState('')
  // The editor used to be visible all the time because its condition was
  // always true. A dedicated flag makes "Add Page" a real action.
  const [showEditor, setShowEditor] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        const list = Object.values(parsed || {}).filter((p) => p && p.slug)
        if (list.length) {
          setPages(list)
          return
        }
      }
    } catch {}
    setPages(Object.values(defaultPages))
  }, [])

  const visiblePages = pages.filter((p) => !p.hidden)
  const hiddenPages = pages.filter((p) => p.hidden)

  const savePages = (next) => {
    const map = {}
    next.forEach((p) => {
      if (p.slug) map[p.slug] = p
    })
    const ok = saveStore('pages', map)
    if (!ok) {
      toast.error('সেভ করা যায়নি। অ্যাডমিন হিসেবে লগইন আছে কিনা দেখুন।')
      return false
    }
    setPages(next)
    window.dispatchEvent(new Event('storage'))
    return true
  }

  const openEditor = (page) => {
    const initial = page
      ? {
          ...JSON.parse(JSON.stringify(page)),
          sections: (page.sections || []).map((section, idx) => ({
            ...section,
            _key: `section-${idx}-${Date.now()}`,
            body: Array.isArray(section.body) ? section.body : [section.body || ''],
            body_bn: Array.isArray(section.body_bn) ? section.body_bn : [section.body_bn || ''],
            bullets: Array.isArray(section.bullets) ? section.bullets : [section.bullets || ''],
            bullets_bn: Array.isArray(section.bullets_bn)
              ? section.bullets_bn
              : [section.bullets_bn || ''],
          })),
        }
      : { ...emptyForm, sections: [] }
    setEditing(page || null)
    setForm(initial)
    setSnapshot(JSON.stringify(initial))
    setShowEditor(true)
  }

  const openAdd = () => openEditor(null)

  const closeEditor = (force = false) => {
    if (
      !force &&
      JSON.stringify(form) !== snapshot &&
      !window.confirm('সেভ না করা পরিবর্তন বাতিল করবেন?')
    ) {
      return
    }
    setShowEditor(false)
    setEditing(null)
    setForm(emptyForm)
    setSnapshot('')
  }

  const addSection = () => {
    setForm((prev) => ({
      ...prev,
      sections: [...(prev.sections || []), newSection()],
    }))
  }

  const updateSection = (key, updates) => {
    setForm((prev) => ({
      ...prev,
      sections: (prev.sections || []).map((s, i) =>
        (s._key || String(i)) === key ? { ...s, ...updates } : s
      ),
    }))
  }

  const removeSection = (key) => {
    setForm((prev) => ({
      ...prev,
      sections: (prev.sections || []).filter((s, i) => (s._key || String(i)) !== key),
    }))
  }

  const handleSave = () => {
    const slug = editing ? editing.slug : slugify(form.slug)
    if (!slug) return toast.error('URL স্লাগ দিতে হবে')
    if (!form.title.trim()) return toast.error('শিরোনাম দিতে হবে')
    const cleaned = {
      ...form,
      slug,
      title: form.title.trim(),
      sections: cleanSections(form.sections),
    }
    if (editing) {
      const current = pages.find((p) => p.slug === editing.slug)
      if (!current) return toast.error('এই পেজটি আর নেই')
      const next = pages.map((p) => (p.slug === editing.slug ? { ...p, ...cleaned } : p))
      if (savePages(next)) toast.success('পেজ আপডেট হয়েছে')
    } else {
      // Re-using the slug of a deleted page restores it instead of failing with
      // "slug already exists" — the tombstone is replaced by the new content.
      const existing = pages.find((p) => p.slug === slug && !p.hidden)
      if (existing) return toast.error('এই URL স্লাগ আগে থেকেই আছে')
      const next = pages.filter((p) => p.slug !== slug).concat({ ...cleaned, hidden: false })
      if (savePages(next)) toast.success('পেজ যোগ হয়েছে')
    }
    closeEditor(true)
  }

  const handleDelete = (slug) => {
    if (
      !confirm(
        'এই পেজটি মুছে ফেলবেন? ভিজিটররা "পেজ পাওয়া যায়নি" দেখবে। “মুছে ফেলা পেজ” তালিকা থেকে আবার ফিরিয়ে আনতে পারবেন।'
      )
    ) {
      return
    }
    const existing = pages.find((p) => p.slug === slug)
    if (!existing) return
    const next = pages.map((p) =>
      p.slug === slug ? { ...p, hidden: true, hiddenAt: new Date().toISOString() } : p
    )
    if (savePages(next)) toast.success('পেজ মুছে ফেলা হয়েছে')
  }

  const restorePage = (slug) => {
    const next = pages.map((p) =>
      p.slug === slug ? { ...p, hidden: false, hiddenAt: undefined } : p
    )
    if (savePages(next)) toast.success('পেজ ফিরিয়ে আনা হয়েছে')
  }

  return (
    <div>
      <AdminPageHeader
        icon={FileText}
        title="পেজ"
        description="সাইটের স্ট্যাটিক পেজের লেখা সম্পাদনা করুন"
        actions={
          <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
            <Plus size={18} />
            নতুন পেজ
          </button>
        }
      />

      <AdminPanel className="mb-5 overflow-hidden">
        {visiblePages.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">শিরোনাম</th>
                  <th className="px-5 py-3">URL স্লাগ</th>
                  <th className="px-5 py-3">সেকশন</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visiblePages.map((page) => (
                  <tr key={page.slug} className="transition hover:bg-orange-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-gray-900" data-no-i18n>
                        {page.title}
                      </p>
                      {page.title_bn ? (
                        <p className="mt-0.5 text-xs text-gray-500" data-no-i18n>
                          {page.title_bn}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-gray-500" data-no-i18n>
                      /page/{page.slug}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-gray-600">
                      {(page.sections || []).length}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditor(page)}
                          className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                          title="এডিট"
                          aria-label={`${page.title || page.slug} এডিট করুন`}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(page.slug)}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                          title="মুছুন"
                          aria-label={`${page.title || page.slug} মুছুন`}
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
        ) : (
          <AdminEmptyState
            icon={FileText}
            title="এখনো কোনো পেজ নেই"
            description="“নতুন পেজ” দিয়ে একটি তৈরি করুন।"
            action={
              <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
                <Plus size={17} />
                নতুন পেজ
              </button>
            }
          />
        )}
      </AdminPanel>

      {hiddenPages.length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="mb-2 text-sm font-semibold text-amber-900">
            {`মুছে ফেলা পেজ (${hiddenPages.length}) — ভিজিটররা এখন "পেজ পাওয়া যায়নি" দেখছে`}
          </h2>
          <ul className="space-y-2">
            {hiddenPages.map((page) => (
              <li
                key={page.slug}
                className="flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900"
              >
                <span className="min-w-0">
                  <span data-no-i18n>{page.title || page.slug}</span>{' '}
                  <span className="font-mono text-xs text-amber-700" data-no-i18n>
                    /page/{page.slug}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => restorePage(page.slug)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-900 shadow-sm transition hover:bg-amber-100"
                >
                  <RotateCcw size={13} /> ফিরিয়ে আনুন
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <AdminModal
        open={showEditor}
        onClose={closeEditor}
        icon={FileText}
        title={editing ? 'পেজ এডিট' : 'নতুন পেজ'}
        subtitle="শিরোনাম, স্লাগ ও পেজের সেকশনগুলো লিখুন"
        maxWidth="max-w-3xl"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => closeEditor()} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="button" onClick={handleSave} className={ADMIN_BTN_PRIMARY}>
              <Save size={17} />
              সেভ করুন
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={ADMIN_LABEL_CLASS}>URL স্লাগ *</label>
              <input
                type="text"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                onBlur={() => {
                  if (!editing) setForm((prev) => ({ ...prev, slug: slugify(prev.slug) }))
                }}
                className={`${ADMIN_INPUT_CLASS} ${editing ? 'cursor-not-allowed bg-gray-50 text-gray-500' : ''}`}
                disabled={!!editing}
                placeholder="about-us"
              />
              <p className="mt-1 text-xs text-gray-500">
                {editing
                  ? 'এডিটের সময় URL স্লাগ বদলানো যায় না, কারণ লিংক আগে থেকেই এটির দিকে দেখায়।'
                  : `/page/${slugify(form.slug) || 'page-slug'}`}
              </p>
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>শিরোনাম (ইংরেজি) *</label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>শিরোনাম (বাংলা)</label>
              <input
                type="text"
                value={form.title_bn || ''}
                onChange={(e) => setForm({ ...form, title_bn: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>উপ-শিরোনাম (ইংরেজি)</label>
              <input
                type="text"
                value={form.subtitle || ''}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={ADMIN_LABEL_CLASS}>উপ-শিরোনাম (বাংলা)</label>
              <input
                type="text"
                value={form.subtitle_bn || ''}
                onChange={(e) => setForm({ ...form, subtitle_bn: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">সেকশন</h3>
              <button
                type="button"
                onClick={addSection}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
              >
                <Plus size={15} /> সেকশন যোগ করুন
              </button>
            </div>
            {(form.sections || []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500">
                এখনো কোনো সেকশন নেই। “সেকশন যোগ করুন” চেপে পেজের অংশ তৈরি করুন।
              </p>
            ) : (
              <div className="space-y-4">
                {(form.sections || []).map((section, idx) => {
                  const key = section._key || String(idx)
                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-gray-200 bg-gray-50/50 p-4"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-gray-800">
                          {`সেকশন ${idx + 1}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSection(key)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50"
                          title="সেকশন মুছুন"
                          aria-label={`সেকশন ${idx + 1} মুছুন`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">
                            শিরোনাম (ইংরেজি)
                          </label>
                          <input
                            type="text"
                            value={section.heading || ''}
                            onChange={(e) => updateSection(key, { heading: e.target.value })}
                            className={ADMIN_INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-gray-600">
                            শিরোনাম (বাংলা)
                          </label>
                          <input
                            type="text"
                            value={section.heading_bn || ''}
                            onChange={(e) => updateSection(key, { heading_bn: e.target.value })}
                            className={ADMIN_INPUT_CLASS}
                          />
                        </div>
                      </div>
                      <div className="mb-3">
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          অনুচ্ছেদ (ইংরেজি, প্রতি লাইনে একটি)
                        </label>
                        <textarea
                          value={linesOf(section.body)}
                          onChange={(e) =>
                            updateSection(key, { body: e.target.value.split('\n') })
                          }
                          className={ADMIN_INPUT_CLASS}
                          rows={3}
                        />
                      </div>
                      <div className="mb-3">
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          অনুচ্ছেদ (বাংলা, প্রতি লাইনে একটি)
                        </label>
                        <textarea
                          value={linesOf(section.body_bn)}
                          onChange={(e) =>
                            updateSection(key, { body_bn: e.target.value.split('\n') })
                          }
                          className={ADMIN_INPUT_CLASS}
                          rows={3}
                        />
                      </div>
                      <div className="mb-3">
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          বুলেট পয়েন্ট (ইংরেজি, প্রতি লাইনে একটি)
                        </label>
                        <textarea
                          value={linesOf(section.bullets)}
                          onChange={(e) =>
                            updateSection(key, { bullets: e.target.value.split('\n') })
                          }
                          className={ADMIN_INPUT_CLASS}
                          rows={3}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-gray-600">
                          বুলেট পয়েন্ট (বাংলা, প্রতি লাইনে একটি)
                        </label>
                        <textarea
                          value={linesOf(section.bullets_bn)}
                          onChange={(e) =>
                            updateSection(key, { bullets_bn: e.target.value.split('\n') })
                          }
                          className={ADMIN_INPUT_CLASS}
                          rows={3}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </AdminModal>
    </div>
  )
}

export default AdminPages
