import { useState, useEffect } from 'react'
import { Plus, Edit, Trash2, Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useProducts } from '../../context/ProductsContext'
import { buildVisionRiceCookerProducts } from '../../data/visionRiceCookers'
import { buildVisionElectricCookerProducts } from '../../data/visionElectricCookers'
import { getMergedCategories } from '../../utils/mergeCategories'
import { pullStore, readLocal } from '../../services/store'

const categoryName = (slug) =>
  getMergedCategories({ includeEmpty: true }).find((category) => category.slug === slug)?.name || slug

const AdminProducts = () => {
  const { products, deleteProduct, replaceProducts } = useProducts()
  const navigate = useNavigate()
  const [adminCategories, setAdminCategories] = useState([])
  const [importing, setImporting] = useState(false)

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

  // One-click import of the Vision kitchen collection: 7 rice cookers and 11
  // electric cookers, all with local photos. Matching slugs are skipped, so
  // pressing the button again never creates duplicates.
  const handleImportVision = async () => {
    if (importing) return
    setImporting(true)
    try {
      // Refresh the product list first. If the admin presses the button before
      // the first cloud pull finishes, merging only with the in-memory list
      // could replace the whole cloud catalog with just these 7 items.
      await pullStore()
      const stored = readLocal('products')
      const base = Array.isArray(stored) ? stored : products
      const byId = new Map(base.map((product) => [String(product.id), product]))
      products.forEach((product) => {
        if (!byId.has(String(product.id))) byId.set(String(product.id), product)
      })
      const current = [...byId.values()]
      const existingSlugs = new Set(current.map((product) => product.slug))
      const missing = [...buildVisionRiceCookerProducts(), ...buildVisionElectricCookerProducts()].filter(
        (product) => !existingSlugs.has(product.slug)
      )

      if (missing.length === 0) {
        toast('Vision-এর সব কিচেন পণ্য আগেই যোগ করা আছে')
        return
      }

      if (!confirm('Vision-এর রাইস কুকার ও ইলেকট্রিক কুকার (কুকার) ছবি ও বিস্তারিতসহ যোগ করা হবে। আগে থেকে থাকলে বাদ যাবে। চালিয়ে যাবেন?')) {
        return
      }

      replaceProducts([...missing, ...current])
      toast.success(`${missing.length}টি Vision পণ্য যোগ হয়েছে`)
    } finally {
      setImporting(false)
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
          <button
            onClick={handleImportVision}
            disabled={importing}
            className="flex items-center bg-white border border-gray-300 text-gray-800 px-4 py-2 rounded-lg hover:border-gray-900 transition disabled:opacity-60 disabled:cursor-wait"
            title="Vision rice cooker collection"
          >
            <Download size={18} className="mr-2" />
            {importing ? 'ইমপোর্ট হচ্ছে…' : 'Vision কিচেন পণ্য ইমপোর্ট'}
          </button>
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
                <td className="px-6 py-4 text-gray-900 font-medium">৳{product.price}</td>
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
