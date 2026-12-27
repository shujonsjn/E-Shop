import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, Package, X } from 'lucide-react'
import { useProducts } from '../../context/ProductsContext'
import { getMergedCategories } from '../../utils/mergeCategories'
import { categoryNameBn } from '../../../shared/category-translations.js'
import { useAdminLang } from '../i18n/AdminLanguage'
import toast from 'react-hot-toast'
import { AdminPageHeader, ADMIN_INPUT_CLASS } from '../../components/admin/AdminUI'
import ImageUpload from '../../components/admin/ImageUpload'
import RichTextEditor from '../../components/admin/RichTextEditor'
import { getMergedBrands } from '../../utils/mergeBrands'
import { getProductSource, hostOf } from '../../utils/source'
import {
  colorsFromNames,
  getProductColors,
  getProductSizes,
  parseOptionText,
} from '../../utils/variants'

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const emptyForm = {
  name: '',
  name_bn: '',
  slug: '',
  category: '',
  subcategory: '',
  brand: '',
  unit: '',
  price: '',
  buyPrice: '',
  oldPrice: '',
  stock: '10',
  badges: '',
  sizes: '',
  colors: '',
  description: '',
  description_bn: '',
  images: [],
  imageUrl: '',
  featured: false,
  top: false,
  sourceSite: '',
  sourceUrl: '',
}

const AdminProductForm = () => {
  const { lang: adminLang } = useAdminLang()
  const navigate = useNavigate()
  const { id } = useParams()
  const isEditMode = !!id
  const { products, addProduct, updateProduct, getProductById } = useProducts()

  const [formData, setFormData] = useState(emptyForm)
  // The product is copied into the form once. Without this guard the form is
  // re-filled whenever the products list changes (cloud sync), which used to
  // throw away a half-typed price or stock value.
  const loadedIdRef = useRef(null)
  // using ImageUpload component now

  const existingProduct = isEditMode ? getProductById(id) : null

  const [brands, setBrands] = useState([])
  useEffect(() => {
    const load = () => {
      try {
        const savedB = localStorage.getItem('gb_admin_brands')
        if (savedB) {
          const parsed = JSON.parse(savedB)
          if (Array.isArray(parsed)) setBrands(parsed)
          else setBrands(getMergedBrands())
        } else {
          setBrands(getMergedBrands())
        }
      } catch {
        setBrands(getMergedBrands())
      }
    }
    load()
    window.addEventListener('storage', load)
    window.addEventListener('focus', load)
    return () => {
      window.removeEventListener('storage', load)
      window.removeEventListener('focus', load)
    }
  }, [])

  const mergedCategories = getMergedCategories({ includeEmpty: true })

  const selectedCategory = mergedCategories.find((category) => category.slug === formData.category)

  useEffect(() => {
    if (!isEditMode) return
    // Already copied this product into the form; later list updates (saves from
    // other tabs, realtime sync) must not overwrite what the admin is typing.
    if (loadedIdRef.current === String(id)) return
    const product = getProductById(id)
    if (!product) return
    loadedIdRef.current = String(id)

    const productImages = product.images || product.gallery || (product.image ? [product.image] : [])
    const productSource = getProductSource(product)
    setFormData({
      name: product.name || '',
      name_bn: product.name_bn || '',
      slug: product.slug || '',
      category: product.category || '',
      subcategory: product.subcategory || '',
      brand: product.brand || '',
      unit: product.unit || '',
      price: product.price ?? '',
      buyPrice: product.buyPrice ?? '',
      oldPrice: product.oldPrice || '',
      stock: product.stock ?? 10,
      badges: Array.isArray(product.badges) ? product.badges.join(', ') : '',
      sizes: getProductSizes(product).join(', '),
      colors: getProductColors(product).map((color) => color.name).join(', '),
      description: Array.isArray(product.description)
        ? product.description.join('\n')
        : product.description || '',
      description_bn: Array.isArray(product.description_bn)
        ? product.description_bn.join('\n')
        : product.description_bn || '',
      images: productImages,
      imageUrl: '',
      featured: Boolean(product.featured),
      top: Boolean(product.top ?? product.topSelling),
      sourceSite: productSource?.site || '',
      sourceUrl: productSource?.url || '',
    })
  }, [id, isEditMode, getProductById])

  const handleAddImage = (val) => {
    setFormData((prev) => ({
      ...prev,
      images: [...prev.images, val],
    }))
  }

  const removeImage = (index) => {
    setFormData((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }))
  }

  const buildProductData = () => {
    const sizes = parseOptionText(formData.sizes)
    const colors = colorsFromNames(formData.colors, existingProduct?.colors || [])
    const rawSourceUrl = formData.sourceUrl.trim()
    const sourceUrl = rawSourceUrl && !/^https?:\/\//i.test(rawSourceUrl)
      ? `https://${rawSourceUrl}`
      : rawSourceUrl
    const currentSizes = Array.isArray(existingProduct?.sizes)
      ? existingProduct.sizes.map((size) => String(size))
      : []
    const currentColors = Array.isArray(existingProduct?.colors) ? existingProduct.colors : []
    const sizesChanged = JSON.stringify(sizes) !== JSON.stringify(currentSizes)
    const colorsChanged = JSON.stringify(colors) !== JSON.stringify(currentColors)

    return {
      name: formData.name.trim(),
      name_bn: formData.name_bn.trim() || formData.name.trim(),
      slug: slugify(formData.slug || formData.name),
      category: formData.category,
      subcategory: formData.subcategory,
      brand: formData.brand || '',
      unit: formData.unit.trim(),
      price: Math.max(0, Math.round(Number(formData.price) || 0)),
      // What we pay to buy the item (reseller/purchase price). It is only used to
      // calculate profit in the admin panel, never shown to customers.
      buyPrice: formData.buyPrice ? Math.max(0, Math.round(Number(formData.buyPrice))) : 0,
      // The "old price" is kept exactly as entered. It used to be reset to 0
      // whenever the current price was raised above it, so the discount vanished
      // on save. The storefront already hides it while it is not higher.
      oldPrice: formData.oldPrice ? Math.max(0, Math.round(Number(formData.oldPrice))) : 0,
      stock: formData.stock === '' ? 0 : Math.max(0, Math.round(Number(formData.stock))),
      badges: formData.badges
        .split(',')
        .map((badge) => badge.trim())
        .filter(Boolean),
      // Sizes/colours typed here belong to the admin from now on, so the 20-minute
      // supplier sync must not overwrite or re-add them.
      sizes,
      sizesSource: sizesChanged
        ? 'admin'
        : existingProduct?.sizesSource || (existingProduct?.supplierId ? 'supplier' : 'admin'),
      colors,
      colorsSource: colorsChanged
        ? 'admin'
        : existingProduct?.colorsSource || (existingProduct?.supplierId ? 'supplier' : 'admin'),
      description: formData.description,
      description_bn: formData.description_bn || formData.description,
      images: formData.images,
      image: formData.images[0],
      gallery: formData.images,
      // Where the product came from. Kept only for the admin panel; customers
      // never see the supplier site or link.
      sourceSite: formData.sourceSite.trim() || hostOf(sourceUrl),
      sourceUrl,
      featured: formData.featured,
      top: formData.top,
      topSelling: formData.top,
      rating: existingProduct?.rating ?? 0,
      reviewCount: existingProduct?.reviewCount ?? 0,
      sold: existingProduct?.sold ?? 0,
    }
  }

  const dirty = Boolean(existingProduct) && (() => {
    const next = buildProductData()
    const sameText = (a, b) => String(a ?? '') === String(b ?? '')
    const textFields = [
      'name', 'name_bn', 'slug', 'category', 'subcategory', 'brand', 'unit',
      'description', 'description_bn',
    ]
    if (textFields.some((field) => !sameText(next[field], existingProduct[field]))) return true
    // Compare against the resolved source so an older generic supplier URL is
    // not reported as an unsaved change.
    const existingSource = getProductSource(existingProduct)
    if (!sameText(next.sourceSite, existingSource?.site || '')) return true
    if (!sameText(next.sourceUrl, existingSource?.url || '')) return true
    if (Number(next.price) !== Number(existingProduct.price ?? 0)) return true
    if (Number(next.buyPrice) !== Number(existingProduct.buyPrice ?? 0)) return true
    if (Number(next.oldPrice) !== Number(existingProduct.oldPrice ?? 0)) return true
    if (Number(next.stock) !== Number(existingProduct.stock ?? 0)) return true
    if (Boolean(next.featured) !== Boolean(existingProduct.featured)) return true
    if (Boolean(next.top) !== Boolean(existingProduct.top ?? existingProduct.topSelling)) return true
    if (JSON.stringify(next.sizes) !== JSON.stringify(getProductSizes(existingProduct))) return true
    if (JSON.stringify(next.colors) !== JSON.stringify(getProductColors(existingProduct))) return true
    const oldImages = existingProduct.images || existingProduct.gallery
      || (existingProduct.image ? [existingProduct.image] : [])
    return JSON.stringify(next.badges) !== JSON.stringify(existingProduct.badges || [])
      || JSON.stringify(next.images) !== JSON.stringify(oldImages)
  })()

  const handleSubmit = (e) => {
    e.preventDefault()

    if (formData.images.length === 0) {
      toast.error('কমপক্ষে একটি ছবি যোগ করুন')
      return
    }

    if (!formData.price) {
      toast.error('বর্তমান দাম লিখুন')
      return
    }

    const slug = slugify(formData.slug || formData.name)
    if (!slug) {
      toast.error('পণ্যের নাম বা URL স্লাগ লিখুন')
      return
    }

    const duplicateSlug = products.some(
      (p) => p.slug === slug && String(p.id) !== String(id)
    )
    if (duplicateSlug) {
      toast.error('আরেকটি পণ্য ইতিমধ্যে এই URL স্লাগ ব্যবহার করছে')
      return
    }

    const productData = buildProductData()

    if (isEditMode) {
      updateProduct(id, productData)
      toast.success('পণ্য আপডেট হয়েছে')
    } else {
      addProduct(productData)
      toast.success('নতুন পণ্য যোগ হয়েছে')
    }
    navigate('/admin/products')
  }

  const fieldClass = ADMIN_INPUT_CLASS

  // The admin can always open the exact supplier product page to verify photos,
  // price and description. Customers never receive this link.
  const typedSourceUrl = formData.sourceUrl.trim()
  const sourcePreviewUrl = typedSourceUrl
    ? /^https?:\/\//i.test(typedSourceUrl)
      ? typedSourceUrl
      : `https://${typedSourceUrl}`
    : getProductSource(existingProduct)?.url || ''

  return (
    <div className="mx-auto max-w-6xl">
      <button
        type="button"
        onClick={() => navigate('/admin/products')}
        className="mb-3 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-gray-600 transition hover:text-gray-900"
      >
        <ArrowLeft size={17} />
        <span>ফিরে যান</span>
      </button>
      <AdminPageHeader
        icon={Package}
        title={isEditMode ? 'পণ্য এডিট' : 'নতুন পণ্য যোগ করুন'}
        description="ছবি, দাম, স্টক, বিবরণ ও সোর্সের তথ্য ঠিক করুন"
      />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Left Column - Main Info */}
          <div className="space-y-5 lg:col-span-2">
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">মৌলিক তথ্য</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">পণ্যের নাম (ইংরেজি) *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className={fieldClass}
                    placeholder="যেমন Ceramic Flower Vase"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">পণ্যের নাম (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.name_bn}
                    onChange={(e) => setFormData({ ...formData, name_bn: e.target.value })}
                    className={fieldClass}
                    placeholder="যেমন সিরামিক ফুলদানি"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">URL স্লাগ</label>
                  <input
                    type="text"
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                    className={fieldClass}
                    placeholder="নাম থেকে নিজে থেকে তৈরি হবে"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    /products/{slugify(formData.slug || formData.name) || 'product-name'}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">ইউনিট / সাইজ</label>
                  <input
                    type="text"
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className={fieldClass}
                    placeholder="যেমন মাঝারি, ১ পিস, ৩০ সেমি"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">সাইজ অপশন</label>
                  <input
                    type="text"
                    value={formData.sizes}
                    onChange={(e) => setFormData({ ...formData, sizes: e.target.value })}
                    className={fieldClass}
                    placeholder="কমা দিয়ে লিখুন: M, L, XL, XXL"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    খালি রাখলে সাপ্লায়ারের লেখা সাইজ ব্যবহার হবে। এখানে কিছু লিখলেই সেটাই দেখাবে।
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">কালার অপশন</label>
                  <input
                    type="text"
                    value={formData.colors}
                    onChange={(e) => setFormData({ ...formData, colors: e.target.value })}
                    className={fieldClass}
                    placeholder="কমা দিয়ে লিখুন: Black, White, Maroon"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    কাস্টমার অর্ডারের আগে এখান থেকে কালার বেছে নেবে।
                  </p>
                </div>
                <div className="md:col-span-2">
                  <RichTextEditor
                    label="বিবরণ (ইংরেজি)"
                    value={formData.description}
                    onChange={(next) => setFormData({ ...formData, description: next })}
                    rows={5}
                    placeholder="পণ্যের বিস্তারিত লিখুন... **মোটা** বা ## বড় শিরোনাম ব্যবহার করতে পারেন"
                  />
                </div>
                <div className="md:col-span-2">
                  <RichTextEditor
                    label="বিবরণ (বাংলা)"
                    value={formData.description_bn}
                    onChange={(next) => setFormData({ ...formData, description_bn: next })}
                    rows={5}
                    placeholder="বাংলায় পণ্যের বিবরণ লিখুন..."
                    hint="খালি রাখলে ইংরেজি বিবরণ দেখানো হবে। টুলবার দিয়ে মোটা/বড় শিরোনাম করা যায়।"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="mb-4 text-base font-semibold text-gray-900 sm:text-lg">ছবি</h2>
              <ImageUpload label="" multiple width={800} height={800} onAddMultiple={handleAddImage} />

              {formData.images.length > 0 && (
                <div className="mt-6">
                  <p className="text-sm font-medium text-gray-700 mb-3">{`আপলোড করা ছবি (${formData.images.length})`}</p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {formData.images.map((img, index) => (
                      <div key={index} className="relative group aspect-square">
                        <img
                          src={img}
                          alt={`পণ্যের ছবি ${index + 1}`}
                          className="w-full h-full object-cover rounded-lg border border-gray-200"
                        />
                        <button
                          type="button"
                          onClick={() => removeImage(index)}
                          className="absolute right-2 top-2 rounded-full bg-red-500 p-1.5 text-white opacity-100 shadow-lg transition hover:bg-red-600 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                          title="ছবি মুছুন"
                          aria-label={`ছবি ${index + 1} মুছুন`}
                        >
                          <X size={16} />
                        </button>
                        {index === 0 && (
                          <span className="absolute bottom-2 left-2 bg-gray-900 text-white text-xs px-2 py-1 rounded-md">
                            প্রধান ছবি
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column - Pricing & Details */}
          <div className="space-y-5">
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="mb-4 text-base font-semibold text-gray-900 sm:text-lg">দাম ও স্টক</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">বর্তমান দাম (৳) *</label>
                  <input
                    type="number"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className={fieldClass}
                    placeholder="1250"
                    min="0"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">ক্রয়মূল্য (৳)</label>
                  <input
                    type="number"
                    value={formData.buyPrice}
                    onChange={(e) => setFormData({ ...formData, buyPrice: e.target.value })}
                    className={fieldClass}
                    placeholder="1000"
                    min="0"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    রিসেল/পাইকারি দাম — শুধু লাভ হিসাবের জন্য, কাস্টমার দেখবে না।
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">আগের দাম (৳)</label>
                  <input
                    type="number"
                    value={formData.oldPrice}
                    onChange={(e) => setFormData({ ...formData, oldPrice: e.target.value })}
                    className={fieldClass}
                    placeholder="1500"
                    min="0"
                  />
                  <p className="text-xs text-gray-500 mt-1">বর্তমান দামের চেয়ে বেশি হলে কাটা দাগসহ দেখানো হবে।</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">স্টক পরিমাণ</label>
                  <input
                    type="number"
                    value={formData.stock}
                    onChange={(e) => setFormData({ ...formData, stock: e.target.value })}
                    className={fieldClass}
                    placeholder="10"
                    min="0"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="mb-4 text-base font-semibold text-gray-900 sm:text-lg">সোর্স / সাপ্লায়ার</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">সোর্স সাইট</label>
                  <input
                    type="text"
                    value={formData.sourceSite}
                    onChange={(e) => setFormData({ ...formData, sourceSite: e.target.value })}
                    className={fieldClass}
                    placeholder="resellerhubbd.com"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    যে সাইট থেকে পণ্যটি নেওয়া হয়েছে। খালি রাখলে লিংক থেকে নিজে থেকে বসবে।
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    সোর্স পণ্যের লিংক
                  </label>
                  <input
                    type="text"
                    value={formData.sourceUrl}
                    onChange={(e) => setFormData({ ...formData, sourceUrl: e.target.value })}
                    onBlur={(e) => {
                      const url = e.target.value.trim()
                      if (!url || formData.sourceSite.trim()) return
                      setFormData((prev) => ({ ...prev, sourceSite: hostOf(url) }))
                    }}
                    className={fieldClass}
                    placeholder="https://resellerhubbd.com/products?q=..."
                  />
                  {sourcePreviewUrl && (
                    <a
                      href={sourcePreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                      title={sourcePreviewUrl}
                    >
                      সাপ্লায়ারের পণ্য লিংক খুলে দেখুন
                      <ExternalLink size={11} />
                    </a>
                  )}
                  <p className="text-xs text-gray-500 mt-1">
                    শুধু অ্যাডমিন প্যানেলে দেখা যায় — কাস্টমার এই লিংক দেখবে না। সাপ্লায়ার সাইটে
                    গিয়ে ঠিক এই পণ্যটি খুঁজে দেখাবে; পণ্যের কার্ডে ক্লিক করলে বিস্তারিত খোলে।
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="mb-4 text-base font-semibold text-gray-900 sm:text-lg">শ্রেণি, ব্র্যান্ড ও ব্যাজ</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">ক্যাটাগরি *</label>
                  <select
                    value={formData.category}
                    onChange={(e) =>
                      setFormData({ ...formData, category: e.target.value, subcategory: '' })
                    }
                    className={`${fieldClass} bg-white`}
                    required
                  >
                    <option value="">ক্যাটাগরি বেছে নিন</option>
                    {mergedCategories.map((category) => (
                      <option key={category.slug} value={category.slug}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">উপ-ক্যাটাগরি</label>
                  <select
                    value={formData.subcategory}
                    onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
                    className={`${fieldClass} bg-white`}
                    disabled={!selectedCategory}
                  >
                    <option value="">উপ-ক্যাটাগরি বেছে নিন</option>
                    {(selectedCategory?.children || []).map((child) => (
                      <option key={child.slug} value={child.slug}>
                        {adminLang === 'en' ? child.name : categoryNameBn(child.name, child.name_bn)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">ব্র্যান্ড</label>
                  <select
                    value={formData.brand}
                    onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                    className={`${fieldClass} bg-white`}
                  >
                    <option value="">ব্র্যান্ড নেই</option>
                    {brands.map((brand) => (
                      <option key={brand.slug} value={brand.name}>
                        {brand.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">ব্যাজ</label>
                  <input
                    type="text"
                    value={formData.badges}
                    onChange={(e) => setFormData({ ...formData, badges: e.target.value })}
                    className={fieldClass}
                    placeholder="Best Selling, New Arrival"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    কমা দিয়ে আলাদা করুন। চেনা ব্যাজ: Best Selling, New Arrival, Offered, Premium।
                  </p>
                </div>
                <div className="flex flex-col gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={formData.featured}
                      onChange={(e) => setFormData({ ...formData, featured: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
                    />
                    ফিচার্ড পণ্যে দেখান
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={formData.top}
                      onChange={(e) => setFormData({ ...formData, top: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
                    />
                    শীর্ষ পণ্যে দেখান
                  </label>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {isEditMode && (
                <p
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${
                    dirty ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-800'
                  }`}
                >
                  {dirty
                    ? 'সেভ করেননি — নিচের “পণ্য আপডেট করুন” বাটনে চাপুন।'
                    : 'সব পরিবর্তন সেভ করা আছে'}
                </p>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-[#EF4A23] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#d63a16]"
              >
                {isEditMode ? 'পণ্য আপডেট করুন' : 'পণ্য যোগ করুন'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/products')}
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
              >
                বাতিল
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}

export default AdminProductForm
