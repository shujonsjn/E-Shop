import { useCallback, useEffect, useState } from 'react'
import { Plus, Edit2, Trash2, Tag } from 'lucide-react'
import toast from 'react-hot-toast'
import ImageUpload from '../../components/admin/ImageUpload'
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
import { getMergedBrands } from '../../utils/mergeBrands'
import { saveStore } from '../../services/store'
import { useProducts } from '../../context/ProductsContext'

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const emptyForm = { name: '', name_bn: '', slug: '', description: '', description_bn: '', logo: '' }

const AdminBrands = () => {
  const [brands, setBrands] = useState([])
  const { products, replaceProducts } = useProducts()

  const reload = useCallback(() => {
    setBrands(getMergedBrands())
  }, [])

  useEffect(() => {
    reload()
    const onStorage = (event) => {
      if (!event.key || event.key === 'gb_brands') reload()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('gb:remote', reload)
    window.addEventListener('focus', reload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('gb:remote', reload)
      window.removeEventListener('focus', reload)
    }
  }, [reload])

  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)

  const closeModal = () => {
    setShowModal(false)
    setEditing(null)
    setForm(emptyForm)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) {
      toast.error('ব্র্যান্ডের নাম দিতে হবে')
      return
    }
    const slug = slugify(form.slug || name)
    if (!slug) {
      toast.error('URL স্লাগ তৈরি করা যায়নি — ইংরেজি অক্ষর ব্যবহার করুন')
      return
    }
    const duplicate = brands.some(
      (b) => b.slug === slug && (!editing || b.slug !== editing.slug)
    )
    if (duplicate) {
      toast.error('আরেকটি ব্র্যান্ড ইতিমধ্যে এই URL স্লাগ ব্যবহার করছে')
      return
    }

    const nextBrand = {
      ...form,
      name,
      slug,
      description: form.description.trim(),
      description_bn: form.description_bn.trim(),
    }

    const updated = editing
      ? brands.map((b) => (b.slug === editing.slug ? { ...b, ...nextBrand } : b))
      : [...brands, nextBrand]

    // Persist first so a failed save never leaves an unsaved row on screen.
    if (!saveStore('brands', updated)) {
      toast.error('সেভ করা যায়নি। অ্যাডমিন হিসেবে লগইন আছে কিনা দেখুন।')
      return
    }
    setBrands(updated)

    // Products store the brand *name*, so renaming a brand must follow through
    // or the brand page (and shop filter) would go empty.
    if (editing && editing.name && editing.name !== name) {
      const renamed = products.map((p) =>
        String(p.brand || '') === String(editing.name)
          ? { ...p, brand: name }
          : p
      )
      const changed = renamed.some((p, i) => p !== products[i])
      if (changed) replaceProducts(renamed)
    }

    window.dispatchEvent(new Event('storage'))
    toast.success(editing ? 'ব্র্যান্ড আপডেট হয়েছে' : 'ব্র্যান্ড যোগ হয়েছে')
    closeModal()
  }

  const handleEdit = (brand) => {
    setEditing(brand)
    setForm({
      name: brand.name || '',
      name_bn: brand.name_bn || '',
      slug: brand.slug || '',
      description: brand.description || '',
      description_bn: brand.description_bn || '',
      logo: brand.logo || '',
    })
    setShowModal(true)
  }

  const handleDelete = (slug) => {
    if (
      !confirm(
        'এই ব্র্যান্ডটি মুছে ফেলবেন? পণ্য নিজের ব্র্যান্ডের নাম ধরে রাখবে, তাই সেগুলো শুধু ব্র্যান্ড পেজে দেখানো বন্ধ হবে।'
      )
    ) {
      return
    }
    const updated = brands.filter((b) => b.slug !== slug)
    if (saveStore('brands', updated)) {
      setBrands(updated)
      window.dispatchEvent(new Event('storage'))
      toast.success('ব্র্যান্ড মুছে ফেলা হয়েছে')
    } else {
      toast.error('মুছে ফেলা যায়নি। অ্যাডমিন হিসেবে লগইন আছে কিনা দেখুন।')
    }
  }

  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm)
    setShowModal(true)
  }

  return (
    <div>
      <AdminPageHeader
        icon={Tag}
        title="ব্র্যান্ড"
        description="পণ্যের ব্র্যান্ড, লোগো ও ব্র্যান্ড পেজের তথ্য পরিচালনা করুন"
        actions={
          <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
            <Plus size={18} />
            নতুন ব্র্যান্ড
          </button>
        }
      />

      <AdminPanel className="overflow-hidden">
        {brands.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">লোগো</th>
                  <th className="px-5 py-3">নাম (ইংরেজি)</th>
                  <th className="px-5 py-3">নাম (বাংলা)</th>
                  <th className="px-5 py-3">URL স্লাগ</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {brands.map((brand) => (
                  <tr key={brand.slug} className="transition hover:bg-orange-50/30">
                    <td className="px-5 py-3.5">
                      {brand.logo ? (
                        <img
                          src={brand.logo}
                          alt={brand.name}
                          className="h-10 w-10 rounded-lg border border-gray-100 bg-white object-contain p-1"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-50 text-gray-400 ring-1 ring-gray-200">
                          <Tag size={16} />
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-gray-900" data-no-i18n>
                      {brand.name}
                    </td>
                    <td className="px-5 py-3.5 text-gray-500" data-no-i18n>
                      {brand.name_bn || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-gray-500" data-no-i18n>
                      {brand.slug}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(brand)}
                          className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                          title="এডিট"
                          aria-label={`${brand.name} এডিট করুন`}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(brand.slug)}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                          title="মুছুন"
                          aria-label={`${brand.name} মুছুন`}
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
            icon={Tag}
            title="এখনো কোনো ব্র্যান্ড নেই"
            description="“নতুন ব্র্যান্ড” চেপে প্রথম ব্র্যান্ড তৈরি করুন।"
            action={
              <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
                <Plus size={17} />
                নতুন ব্র্যান্ড
              </button>
            }
          />
        )}
      </AdminPanel>

      <AdminModal
        open={showModal}
        onClose={closeModal}
        icon={Tag}
        title={editing ? 'ব্র্যান্ড এডিট' : 'নতুন ব্র্যান্ড'}
        subtitle="ইংরেজি ও বাংলা নাম, স্লাগ ও লোগো ঠিক করুন"
        maxWidth="max-w-lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="brand-form" className={ADMIN_BTN_PRIMARY}>
              {editing ? 'আপডেট করুন' : 'সেভ করুন'}
            </button>
          </div>
        }
      >
        <form id="brand-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>ব্র্যান্ডের নাম (ইংরেজি) *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>ব্র্যান্ডের নাম (বাংলা)</label>
            <input
              type="text"
              value={form.name_bn}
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
              className={`${ADMIN_INPUT_CLASS} ${editing ? 'cursor-not-allowed bg-gray-50 text-gray-500' : ''}`}
              placeholder="নাম থেকে নিজে থেকে তৈরি হবে"
              readOnly={Boolean(editing)}
            />
            <p className="mt-1 text-xs text-gray-500">
              {editing
                ? 'স্লাগ পরে বদলালে পুরোনো ব্র্যান্ড লিংক কাজ করবে না, তাই এডিটে এটি লক থাকে।'
                : `/brand/${form.slug || slugify(form.name) || 'brand-name'}`}
            </p>
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>বিবরণ (ইংরেজি)</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={2}
              className={ADMIN_INPUT_CLASS}
              placeholder="ব্র্যান্ড পেজে দেখানো সংক্ষিপ্ত পরিচিতি"
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>বিবরণ (বাংলা)</label>
            <textarea
              value={form.description_bn}
              onChange={(e) => setForm({ ...form, description_bn: e.target.value })}
              rows={2}
              className={ADMIN_INPUT_CLASS}
              placeholder="ব্র্যান্ড পেজে দেখানো সংক্ষিপ্ত বাংলা পরিচিতি"
            />
          </div>
          <ImageUpload
            label="ব্র্যান্ড লোগো"
            value={form.logo}
            onChange={(val) => setForm({ ...form, logo: val })}
            width={320}
            height={100}
            fit="contain"
          />
        </form>
      </AdminModal>
    </div>
  )
}

export default AdminBrands
