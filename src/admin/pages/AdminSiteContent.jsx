import { useCallback, useEffect, useState } from 'react'
import { useSettings } from '../../context/SettingsContext'
import { useProducts } from '../../context/ProductsContext'
import { Plus, Edit2, Trash2, CloudUpload } from 'lucide-react'
import toast from 'react-hot-toast'
import ImageUpload from '../../components/admin/ImageUpload'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import { containsDataUrl, migrateDataUrls } from '../../services/media'
import { getStaged, hasStaged, readLocal, saveStore, stageStore } from '../../services/store'
import { supabase } from '../../lib/supabase'
import { buildMessage, DEMO_ORDER } from '../../../shared/whatsapp-message.js'

const WHATSAPP_DEMO_MESSAGE = buildMessage(DEMO_ORDER)

const AdminSiteContent = () => {
  const { settings, saveSettingsNow, updateSettings, updateSiteContent, updateHeroSlide, addHeroSlide, deleteHeroSlide, updateSideBanner, deleteSideBanner, addSideBanner, updatePromoBanner, deletePromoBanner, addPromoBanner } = useSettings()
  const { products, replaceProducts } = useProducts()
  const [activeTab, setActiveTab] = useState('general')
  const [showHeroModal, setShowHeroModal] = useState(false)
  const [editingHero, setEditingHero] = useState(null)
  const [heroForm, setHeroForm] = useState({ image: '', href: '', alt: '' })
  const [migrating, setMigrating] = useState(false)
  const [testNumber, setTestNumber] = useState('')
  const [testingWhatsApp, setTestingWhatsApp] = useState(false)

  // The cleanup banner is only useful while a base64 image really exists in
  // settings/products/categories. After a successful migration it disappears.
  const detectCleanupNeeded = useCallback(
    () =>
      containsDataUrl(readLocal('settings')) ||
      containsDataUrl(readLocal('products')) ||
      containsDataUrl(readLocal('categories')),
    []
  )
  const [needsCleanup, setNeedsCleanup] = useState(detectCleanupNeeded)
  useEffect(() => {
    const refresh = () => setNeedsCleanup(detectCleanupNeeded())
    window.addEventListener('gb:remote', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('gb:remote', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [detectCleanupNeeded])

  // Editable "Why buy from us" card shown on the product detail page.
  const whyBuyPoints = Array.isArray(settings.siteContent?.whyBuyPoints)
    ? settings.siteContent.whyBuyPoints
    : []
  const updateWhyBuyPoint = (index, patch) => {
    updateSiteContent({
      whyBuyPoints: whyBuyPoints.map((point, i) => (i === index ? { ...point, ...patch } : point)),
    })
  }
  const addWhyBuyPoint = () => {
    updateSiteContent({ whyBuyPoints: [...whyBuyPoints, { en: '', bn: '' }] })
  }
  const removeWhyBuyPoint = (index) => {
    updateSiteContent({ whyBuyPoints: whyBuyPoints.filter((_, i) => i !== index) })
  }
  const resetWhyBuyPoints = () => {
    updateSiteContent({
      whyBuyTitle: 'Why buy from us',
      whyBuyTitleBn: 'কেন আমাদের কাছ থেকে কিনবেন',
      whyBuyPoints: [
        { en: 'Direct sourcing, no middlemen', bn: 'সরাসরি সোর্সিং, কোনো মধ্যস্বত্বভোগী নেই' },
        { en: 'Checked before every dispatch', bn: 'প্রতিবার পাঠানোর আগে যাচাই' },
        { en: 'Secure packaging, sealed products', bn: 'নিরাপদ প্যাকেজিং, সিলড পণ্য' },
        { en: '7-day happy return policy', bn: '৭ দিনের হ্যাপি রিটার্ন নীতি' },
      ],
    })
    toast.success('ডিফল্ট লেখা ফিরিয়ে আনা হয়েছে — সেভ করতে ভুলবেন না')
  }

  // Moves every base64 image currently stored in settings/products/categories
  // into the public `media` bucket and swaps them for their URL. This is what
  // keeps the shared store rows small and localStorage under the browser quota.
  const migrateImages = async () => {
    if (!window.confirm('সব base64 ছবি Supabase Storage-এ সরিয়ে নেওয়া হবে। চালিয়ে যাবেন?')) {
      return
    }
    setMigrating(true)
    const loading = toast.loading('ছবিগুলো আপলোড হচ্ছে…')
    try {
      const settingsResult = await migrateDataUrls(settings, 'settings')
      const productsResult = await migrateDataUrls(products, 'products')
      // Categories may have an unsaved draft in another admin screen; migrate
      // that draft instead of overwriting it with the last saved copy.
      const categoriesStaged = hasStaged('categories')
      const categoriesSource = categoriesStaged ? getStaged('categories') : readLocal('categories')
      const categoriesResult = categoriesSource
        ? await migrateDataUrls(categoriesSource, 'categories')
        : { value: categoriesSource, uploaded: 0, failed: 0 }

      if (settingsResult.uploaded > 0) {
        updateSettings(settingsResult.value)
        saveStore('settings', settingsResult.value)
      }
      if (productsResult.uploaded > 0) replaceProducts(productsResult.value)
      if (categoriesResult.uploaded > 0) {
        if (categoriesStaged) {
          stageStore('categories', categoriesResult.value)
        } else {
          saveStore('categories', categoriesResult.value)
          // Refresh the navbar/footer/home category lists in this tab right away.
          window.dispatchEvent(new CustomEvent('gb:remote', { detail: ['categories'] }))
          window.dispatchEvent(new Event('storage'))
        }
      }

      const total = settingsResult.uploaded + productsResult.uploaded + categoriesResult.uploaded
      const failed = settingsResult.failed + productsResult.failed + categoriesResult.failed
      if (total === 0) {
        toast.error('কোনো base64 ছবি পাওয়া যায়নি', { id: loading })
      } else {
        toast.success(
          `${total}টি ছবি Storage-এ সরানো হয়েছে${failed ? ` · ${failed}টি ব্যর্থ` : ''}`,
          { id: loading, duration: 8000 }
        )
      }
    } catch {
      toast.error('ছবি সরানো যায়নি, আবার চেষ্টা করুন।', { id: loading })
    } finally {
      setNeedsCleanup(detectCleanupNeeded())
      setMigrating(false)
    }
  }

  const handleHeroSubmit = (e) => {
    e.preventDefault()
    if (!heroForm.image) {
      toast.error('একটি ছবি যোগ করুন')
      return
    }
    if (editingHero) {
      updateHeroSlide(editingHero.id, { ...heroForm })
      toast.success('হিরো স্লাইড আপডেট হয়েছে')
    } else {
      addHeroSlide({ ...heroForm })
      toast.success('হিরো স্লাইড যোগ হয়েছে')
    }
    setTimeout(() => {
      setShowHeroModal(false)
      setEditingHero(null)
      setHeroForm({ image: '', href: '', alt: '' })
    }, 100)
  }

  const sendTestWhatsApp = async () => {
    if (!supabase) {
      toast.error('অ্যাডমিন সেশন পাওয়া যায়নি। আবার লগইন করুন।')
      return
    }
    setTestingWhatsApp(true)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token || ''
      if (!token) {
        toast.error('অ্যাডমিন সেশন পাওয়া যায়নি। আবার লগইন করুন।')
        return
      }
      const response = await fetch('/api/notify/order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ test: true, to: testNumber.trim() }),
      })
      const data = await response.json().catch(() => null)
      if (response.ok && data?.ok) {
        toast.success('টেস্ট নোটিফিকেশন পাঠানো হয়েছে — WhatsApp/Telegram চেক করুন।', { duration: 7000 })
      } else if (data?.code === 'not_configured') {
        toast.error(
          'কোনো নোটিফিকেশন প্রোভাইডার সেট করা নেই। Vercel-এ TELEGRAM_BOT_TOKEN ও TELEGRAM_CHAT_ID অথবা CALLMEBOT_API_KEY যোগ করুন।',
          { duration: 9000 }
        )
      } else if (data?.code === 'recipient_missing') {
        toast.error(
          'প্রাপকের WhatsApp নম্বর পাওয়া যায়নি। উপরে WhatsApp নম্বর দিন বা টেস্ট নম্বর লিখুন।',
          { duration: 7000 }
        )
      } else if (data?.code === 'forbidden') {
        toast.error('অ্যাডমিন সেশন পাওয়া যায়নি। আবার লগইন করুন।')
      } else if (data?.code === 'bad_recipient') {
        toast.error('টেস্ট নম্বরটি সঠিক নয়। দেশের কোডসহ নম্বর দিন।')
      } else if (data?.code === 'telegram_unauthorized') {
        toast.error(
          'Telegram bot token ভুল বা পুরোনো। Vercel-এ KINILEORDER_BOT (বা TELEGRAM_BOT_TOKEN)-এর মান BotFather-এর নতুন token দিয়ে বদলে Redeploy করুন।',
          { duration: 11000 }
        )
      } else if (data?.code === 'telegram_chat_unavailable') {
        toast.error(
          'Telegram chat ID ভুল, অথবা বটকে Start করা হয়নি। @userinfobot থেকে সঠিক chat ID নিন এবং @Kinile_order_bot-এ Start/hi পাঠান।',
          { duration: 11000 }
        )
      } else if (data?.code === 'telegram_conflict') {
        toast.error(
          'Telegram webhook সেট আছে বলে মেসেজ পাঠানো যাচ্ছে না। BotFather-এ /deletewebhook চালিয়ে আবার চেষ্টা করুন।',
          { duration: 11000 }
        )
      } else if (
        ['whatsapp_api_error', 'whatsapp_network_error', 'telegram_api_error', 'telegram_network_error'].includes(
          data?.code
        )
      ) {
        toast.error(
          'নোটিফিকেশন প্রোভাইডার মেসেজ পাঠাতে পারেনি। API key, bot token ও চ্যাট/নম্বর ঠিক আছে কি না দেখুন।',
          { duration: 8000 }
        )
      } else {
        toast.error('টেস্ট নোটিফিকেশন পাঠানো যায়নি। আবার চেষ্টা করুন।')
      }
    } catch {
      toast.error('টেস্ট নোটিফিকেশন পাঠানো যায়নি। আবার চেষ্টা করুন।')
    } finally {
      setTestingWhatsApp(false)
    }
  }

  return (
    <div>
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">সাইট কনটেন্ট</h1>
        <p className="text-gray-500 mt-1">ব্যানার, লোগো, ফুটার ও অন্যান্য তথ্য পরিচালনা করুন</p>
      </div>

      <div className="mb-6 rounded-lg border border-blue-100 bg-blue-50 p-4">
        <p className="text-sm font-semibold text-blue-900">ছবির সাইজ (আপলোডে স্বয়ংক্রিয় ঠিক হয়)</p>
        <p className="mt-1 text-xs text-blue-800">
          যেকোনো সাইজের ছবি আপলোড করলেও নিচের সাইজে অটো রিসাইজ/ক্রপ হয়ে সেভ হবে।
        </p>
        <div className="mt-3 grid grid-cols-1 gap-1.5 text-[12px] text-blue-900 sm:grid-cols-2 lg:grid-cols-3">
          <span>• সাইট লোগো — <b>400 × 100</b> (ভেতরে ফিট)</span>
          <span>• হিরো স্লাইড — <b>1400 × 600</b> (৭:৩)</span>
          <span>• সাইড ব্যানার — <b>600 × 340</b></span>
          <span>• প্রমো ব্যানার — <b>1200 × 480</b> (৫:২)</span>
          <span>• ক্যাটাগরি আইকন — <b>400 × 400</b> (ভেতরে ফিট)</span>
          <span>• পণ্যের ছবি — <b>800 × 800</b></span>
          <span>• ব্র্যান্ড লোগো — <b>320 × 100</b> (ভেতরে ফিট)</span>
        </div>
      </div>

      {needsCleanup && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <CloudUpload size={16} /> ছবির স্টোরেজ পরিষ্কার করুন
              </p>
              <p className="mt-1 max-w-2xl text-xs text-amber-800">
                পুরোনো ছবিগুলো base64 হিসেবে সেটিংস, পণ্য ও ক্যাটাগরির ভেতরে আছে, তাই
                সাইট ও localStorage ভারী হচ্ছে। একবার চাপলে সব ছবি Supabase Storage-এ
                চলে যাবে এবং হালকা URL দিয়ে বদলে যাবে। নতুন আপলোডও এখন সরাসরি
                Storage-এ যাবে।
              </p>
            </div>
            <button
              type="button"
              onClick={migrateImages}
              disabled={migrating}
              className="inline-flex items-center gap-2 rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              <CloudUpload size={16} />
              {migrating ? 'সরানো হচ্ছে…' : 'ছবি Storage-এ সরান'}
            </button>
          </div>
        </div>
      )}

      <div className="flex gap-2 mb-6 border-b flex-wrap">
        {[
          { key: 'general', label: 'সাধারণ' },
          { key: 'hero', label: 'হিরো স্লাইডার' },
          { key: 'banners', label: 'ব্যানার' },
          { key: 'footer', label: 'ফুটার' },
        ].map((tab) => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)} className={`px-4 py-2 font-medium ${activeTab === tab.key ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-600'}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'general' && (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-bold mb-4">সাধারণ সেটিংস</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium mb-1">সাইটের নাম</label>
              <input type="text" value={settings.siteName} onChange={(e) => updateSettings({ siteName: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ট্যাগলাইন (ইংরেজি)</label>
              <input
                type="text"
                value={settings.siteTagline ?? ''}
                onChange={(e) => updateSettings({ siteTagline: e.target.value })}
                placeholder="Your Ultimate Choice for Life"
                className="w-full px-3 py-2 border rounded"
              />
              <p className="mt-1 text-xs text-gray-500">ডেস্কটপে লোগোর নিচে দেখানো হয়। খালি রাখলে দেখাবে না।</p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ট্যাগলাইন (বাংলা)</label>
              <input
                type="text"
                value={settings.siteTagline_bn ?? ''}
                onChange={(e) => updateSettings({ siteTagline_bn: e.target.value })}
                placeholder="লোগোর নিচে দেখানো বাংলা ট্যাগলাইন"
                className="w-full px-3 py-2 border rounded"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium mb-1">SEO বিবরণ (সার্চ ইঞ্জিনের জন্য)</label>
              <input
                type="text"
                value={settings.siteDescription ?? ''}
                onChange={(e) => updateSettings({ siteDescription: e.target.value })}
                placeholder="কিচেন ও হোম অ্যাপ্লায়েন্স, ইলেকট্রনিকস, লাইফস্টাইল পণ্য ও শোপিস — দ্রুত হোম ডেলিভারিসহ বাংলাদেশে অনলাইনে কিনুন।"
                className="w-full px-3 py-2 border rounded"
              />
            </div>
            <ImageUpload
              label="সাইট লোগো"
              value={settings.siteLogo || ''}
              onChange={(val) => updateSettings({ siteLogo: val })}
              width={400}
              height={100}
              fit="contain"
            />
            <div>
              <label className="block text-sm font-medium mb-1">ইমেইল</label>
              <input type="email" value={settings.siteEmail} onChange={(e) => updateSettings({ siteEmail: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ফোন</label>
              <input type="text" value={settings.sitePhone} onChange={(e) => updateSettings({ sitePhone: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">হোয়াটসঅ্যাপ নম্বর</label>
              <input type="text" value={settings.whatsappNumber} onChange={(e) => updateSettings({ whatsappNumber: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">অর্ডারের জন্য কল নম্বর</label>
              <input type="text" value={settings.callOrderNumber || settings.sitePhone || ''} onChange={(e) => updateSettings({ callOrderNumber: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ঠিকানা</label>
              <input type="text" value={settings.siteAddress} onChange={(e) => updateSettings({ siteAddress: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div className="md:col-span-2 rounded-lg border border-green-200 bg-green-50/60 p-4">
              <h3 className="text-base font-semibold text-gray-900">নতুন অর্ডার নোটিফিকেশন (ডেমো)</h3>
              <p className="mt-1 text-sm text-gray-600">
                নতুন অর্ডার এলে WhatsApp অথবা Telegram-এ নিচের মতো মেসেজ স্বয়ংক্রিয়ভাবে যাবে। নিচের বাটন দিয়ে এখনই একটি টেস্ট মেসেজ পাঠিয়ে দেখতে পারেন।
              </p>
              <pre className="mt-3 whitespace-pre-wrap rounded-md border border-green-200 bg-white p-3 text-sm text-gray-800 font-sans">{WHATSAPP_DEMO_MESSAGE}</pre>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="block text-sm font-medium mb-1">টেস্ট নম্বর (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={testNumber}
                    onChange={(e) => setTestNumber(e.target.value)}
                    placeholder="খালি রাখলে সেটিংসের WhatsApp নম্বরে যাবে"
                    className="w-full px-3 py-2 border rounded bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={sendTestWhatsApp}
                  disabled={testingWhatsApp}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
                >
                  {testingWhatsApp ? 'পাঠানো হচ্ছে...' : 'টেস্ট নোটিফিকেশন পাঠান'}
                </button>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                টেস্ট পাঠাতে Vercel-এ Telegram বট (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID) অথবা WhatsApp প্রোভাইডার (CallMeBot/Meta Cloud API) সেট থাকতে হবে।
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">টপ বার লেখা (ইংরেজি)</label>
              <input
                type="text"
                value={settings.topBarText ?? ''}
                onChange={(e) => updateSettings({ topBarText: e.target.value })}
                placeholder="Free delivery on orders above ৳2,000"
                className="w-full px-3 py-2 border rounded"
              />
              <p className="mt-1 text-xs text-gray-500">
                খালি রাখলে ডেলিভারি সেটিং থেকে ফ্রি ডেলিভারির লেখা নিজে থেকেই তৈরি হবে।
                Delivery পেজে ফ্রি ডেলিভারির সীমা 0 (বন্ধ) থাকলে এখানে লেখা &quot;ফ্রি
                ডেলিভারি&quot; সাইটে দেখানো হবে না।
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">টপ বার লেখা (বাংলা)</label>
              <input
                type="text"
                value={settings.topBarText_bn ?? ''}
                onChange={(e) => updateSettings({ topBarText_bn: e.target.value })}
                placeholder="৳১,০০০ টাকার বেশি অর্ডারে ফ্রি ডেলিভারি"
                className="w-full px-3 py-2 border rounded"
              />
              <p className="mt-1 text-xs text-gray-500">
                বাংলা মোডে এটি দেখাবে। খালি রাখলে ইংরেজি লেখাটাই ব্যবহার হবে।
              </p>
            </div>
          </div>
          <h3 className="text-lg font-bold mb-3 mt-6">সোশ্যাল লিংক</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium mb-1">ফেসবুক</label>
              <input type="text" value={settings.facebook} onChange={(e) => updateSettings({ facebook: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ইনস্টাগ্রাম</label>
              <input type="text" value={settings.instagram} onChange={(e) => updateSettings({ instagram: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ইউটিউব</label>
              <input type="text" value={settings.youtube} onChange={(e) => updateSettings({ youtube: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
          </div>
          <h3 className="text-lg font-bold mb-3 mt-6">হোম CTA ব্যানার</h3>
          <p className="text-sm text-gray-500 mb-3">
            হোম পেজের নিচের কালো ব্যানার (&quot;Everything for your home, in one place&quot;)।
            খালি রাখলে ডিফল্ট লেখা দেখাবে।
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium mb-1">CTA শিরোনাম (ইংরেজি)</label>
              <input type="text" value={settings.siteContent?.ctaTitle ?? ''} onChange={(e) => updateSiteContent({ ctaTitle: e.target.value })} placeholder="Everything for your home, in one place" className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">CTA শিরোনাম (বাংলা)</label>
              <input type="text" value={settings.siteContent?.ctaTitleBn ?? ''} onChange={(e) => updateSiteContent({ ctaTitleBn: e.target.value })} placeholder="ঘরের প্রয়োজনীয় সবকিছু, এক জায়গায়" className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">CTA উপ-শিরোনাম (ইংরেজি)</label>
              <input type="text" value={settings.siteContent?.ctaSubtitle ?? ''} onChange={(e) => updateSiteContent({ ctaSubtitle: e.target.value })} placeholder="Free delivery on orders above ৳2,000 · Cash on delivery available" className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">CTA উপ-শিরোনাম (বাংলা)</label>
              <input type="text" value={settings.siteContent?.ctaSubtitleBn ?? ''} onChange={(e) => updateSiteContent({ ctaSubtitleBn: e.target.value })} placeholder="৳২,০০০ টাকার বেশি অর্ডারে ফ্রি ডেলিভারি" className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">বাটনের লেখা (ইংরেজি)</label>
              <input type="text" value={settings.siteContent?.ctaButton ?? ''} onChange={(e) => updateSiteContent({ ctaButton: e.target.value })} placeholder="Shop Now" className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">বাটনের লেখা (বাংলা)</label>
              <input type="text" value={settings.siteContent?.ctaButtonBn ?? ''} onChange={(e) => updateSiteContent({ ctaButtonBn: e.target.value })} placeholder="এখনই কিনুন" className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">বাটনের লিংক</label>
              <input type="text" value={settings.siteContent?.ctaHref ?? ''} onChange={(e) => updateSiteContent({ ctaHref: e.target.value })} placeholder="/shop" className="w-full px-3 py-2 border rounded" />
            </div>
          </div>
          <p className="mb-4 text-xs text-gray-500">
            CTA-তে ফ্রি ডেলিভারির অঙ্ক লেখা থাকলে সেটি Delivery পেজের সীমার সাথে মিলিয়ে দেখানো হয়।
            সীমা 0 (বন্ধ) থাকলে ফ্রি ডেলিভারির দাবি বাদ দিয়ে শুধু &quot;ক্যাশ অন ডেলিভারি&quot; দেখাবে।
          </p>

          <h3 className="text-lg font-bold mb-1 mt-6">পণ্যের পেজ — “কেন আমাদের কাছ থেকে কিনবেন”</h3>
          <p className="text-sm text-gray-500 mb-4">
            পণ্যের বিবরণ ট্যাবে ডান পাশের ছোট কার্ডটি এখান থেকে বদলাতে পারবেন। কোনো লেখা
            খালি রাখলে সেখানে ডিফল্ট লেখা দেখাবে।
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-medium mb-1">শিরোনাম (ইংরেজি)</label>
              <input
                type="text"
                value={settings.siteContent?.whyBuyTitle ?? ''}
                onChange={(e) => updateSiteContent({ whyBuyTitle: e.target.value })}
                placeholder="Why buy from us"
                className="w-full px-3 py-2 border rounded"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">শিরোনাম (বাংলা)</label>
              <input
                type="text"
                value={settings.siteContent?.whyBuyTitleBn ?? ''}
                onChange={(e) => updateSiteContent({ whyBuyTitleBn: e.target.value })}
                placeholder="কেন আমাদের কাছ থেকে কিনবেন"
                className="w-full px-3 py-2 border rounded"
              />
            </div>
          </div>
          <div className="space-y-2">
            {whyBuyPoints.map((point, index) => (
              <div
                key={index}
                className="grid grid-cols-1 gap-2 rounded border border-gray-200 bg-gray-50 p-3 md:grid-cols-[1fr_1fr_auto]"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-500">
                    {`পয়েন্ট ${index + 1} (ইংরেজি)`}
                  </label>
                  <input
                    type="text"
                    value={point?.en ?? ''}
                    onChange={(e) => updateWhyBuyPoint(index, { en: e.target.value })}
                    placeholder="Direct sourcing, no middlemen"
                    className="w-full px-3 py-2 border rounded bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-500">
                    {`পয়েন্ট ${index + 1} (বাংলা)`}
                  </label>
                  <input
                    type="text"
                    value={point?.bn ?? ''}
                    onChange={(e) => updateWhyBuyPoint(index, { bn: e.target.value })}
                    placeholder="সরাসরি সোর্সিং, কোনো মধ্যস্বত্বভোগী নেই"
                    className="w-full px-3 py-2 border rounded bg-white text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeWhyBuyPoint(index)}
                  className="self-end justify-self-start rounded p-2 text-red-600 hover:bg-red-50 md:justify-self-end"
                  title="এই পয়েন্টটি মুছুন"
                  aria-label={`পয়েন্ট ${index + 1} মুছুন`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {whyBuyPoints.length === 0 && (
              <p className="rounded border border-dashed border-gray-300 bg-gray-50 px-3 py-3 text-sm text-gray-500">
                কোনো পয়েন্ট নেই — সাইটে ডিফল্ট ৪টি পয়েন্ট দেখাবে। নিচের বাটনে চাপ দিয়ে যোগ করুন।
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={addWhyBuyPoint}
              className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
            >
              <Plus size={15} /> নতুন পয়েন্ট যোগ করুন
            </button>
            <button
              type="button"
              onClick={resetWhyBuyPoints}
              className="text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              ডিফল্ট লেখা ফিরিয়ে আনুন
            </button>
            <span className="text-xs text-gray-500">
              পরিবর্তন লাইভ হবে উপরের “সেভ” বাটনে চাপলে।
            </span>
          </div>
        </div>
      )}

      {activeTab === 'hero' && (
        <div>
          <div className="flex justify-between mb-4">
            <h2 className="text-xl font-bold">হিরো স্লাইডার</h2>
            <div className="flex gap-2">
              <button onClick={() => { setEditingHero(null); setHeroForm({ image: '', href: '', alt: '' }); setShowHeroModal(true) }} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"><Plus size={20} /> স্লাইড যোগ করুন</button>
            </div>
          </div>
          {(settings.siteContent?.heroSlides || []).length === 0 ? (
            <div className="text-center py-8 text-gray-500 bg-white rounded-lg shadow">এখনো কোনো স্লাইড যোগ করা হয়নি</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.isArray(settings.siteContent?.heroSlides) && settings.siteContent.heroSlides.map((slide) => (
                <div key={slide.id} className="bg-white rounded-lg shadow overflow-hidden">
                  {slide.image ? <img src={slide.image} alt={slide.alt || 'হিরো স্লাইড'} className="w-full h-48 object-cover" /> : <div className="w-full h-48 bg-gray-100 flex items-center justify-center text-gray-400">কোনো ছবি নেই</div>}
                  <div className="p-4">
                    <p className="text-sm text-gray-600 mb-2">লিংক: {slide.href || '-'}</p>
                    <p className="text-sm text-gray-600 mb-3">Alt: {slide.alt || '-'}</p>
                    <div className="flex gap-2">
                      <button onClick={() => { setEditingHero(slide); setHeroForm({ image: slide.image || '', href: slide.href || '', alt: slide.alt || '' }); setShowHeroModal(true) }} className="flex items-center gap-1 text-blue-600 hover:text-blue-800"><Edit2 size={16} /> এডিট</button>
                      <button onClick={() => { if (confirm('এই স্লাইডটি মুছে ফেলবেন?')) { deleteHeroSlide(slide.id); toast.success('মুছে ফেলা হয়েছে') } }} className="flex items-center gap-1 text-red-600 hover:text-red-800"><Trash2 size={16} /> মুছুন</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'banners' && (
        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold mb-1">পেজ ব্যানার</h2>
            <p className="text-sm text-gray-500 mb-4">
              Shop/ক্যাটাগরি, Offer Zone ও Brands পেজের উপরের বড় ব্যানার। প্রতিটি
              পেজের জন্য আলাদা ছবি দিতে পারবেন। ছবি না দিলে ব্যানারটি শুধু কালো
              ব্যাকগ্রাউন্ডে শিরোনামসহ দেখাবে — কোনো ডেমো ছবি বসবে না।
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ImageUpload
                label="Shop / ক্যাটাগরি ব্যানার"
                value={settings.pageBanners?.shop || ''}
                onChange={(val) => updateSettings({ pageBanners: { ...(settings.pageBanners || {}), shop: val } })}
                width={1400}
                height={400}
                fit="cover"
              />
              <ImageUpload
                label="Offer Zone ব্যানার"
                value={settings.pageBanners?.offer || ''}
                onChange={(val) => updateSettings({ pageBanners: { ...(settings.pageBanners || {}), offer: val } })}
                width={1400}
                height={400}
                fit="cover"
              />
              <ImageUpload
                label="Brands পেজের ব্যানার"
                value={settings.pageBanners?.brands || ''}
                onChange={(val) => updateSettings({ pageBanners: { ...(settings.pageBanners || {}), brands: val } })}
                width={1400}
                height={400}
                fit="cover"
              />
            </div>
          </div>
          <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold mb-1">সাইড ব্যানার</h2>
            <button
              onClick={() => {
                addSideBanner({ image: '', href: '/shop', alt: '' })
                toast.success('সাইড ব্যানার স্লট যোগ হয়েছে — ছবি আপলোড করুন')
              }}
              className="flex items-center gap-2 rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
            >
              <Plus size={16} /> সাইড ব্যানার যোগ করুন
            </button>
          </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(Array.isArray(settings.siteContent?.sideBanners) ? settings.siteContent.sideBanners : []).map((banner) => (
                <div key={banner.id} className="border rounded overflow-hidden">
                  {banner.image ? (
                    <img src={banner.image} alt={banner.alt || 'সাইড ব্যানার'} className="w-full h-32 object-cover" />
                  ) : (
                    <div className="flex h-32 w-full items-center justify-center bg-gray-100 text-sm text-gray-400">
                      এখনো কোনো ছবি নেই
                    </div>
                  )}
                  <div className="p-3 space-y-2">
                    <ImageUpload
                      label="সাইড ব্যানারের ছবি"
                      value={banner.image}
                      onChange={(val) => updateSideBanner(banner.id, { image: val })}
                      width={600}
                      height={340}
                    />
                    <input type="text" value={banner.href || ''} onChange={(e) => updateSideBanner(banner.id, { href: e.target.value })} className="w-full px-2 py-1 border rounded text-sm" placeholder="লিংক (যেমন /shop)" />
                    <input type="text" value={banner.alt || ''} onChange={(e) => updateSideBanner(banner.id, { alt: e.target.value })} className="w-full px-2 py-1 border rounded text-sm" placeholder="Alt টেক্সট" />
                    <button
                      onClick={() => {
                        if (confirm('এই সাইড ব্যানারটি মুছে ফেলবেন?')) {
                          deleteSideBanner(banner.id)
                          toast.success('সাইড ব্যানার মুছে ফেলা হয়েছে')
                        }
                      }}
                      className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-800"
                    >
                      <Trash2 size={15} /> ব্যানার মুছুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {(Array.isArray(settings.siteContent?.sideBanners) ? settings.siteContent.sideBanners : []).length === 0 && (
              <p className="text-sm text-gray-500">কোনো সাইড ব্যানার নেই। উপরে “সাইড ব্যানার যোগ করুন” চাপুন।</p>
            )}
          </div>
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">প্রমো ব্যানার</h2>
              <button
                onClick={() => {
                  addPromoBanner({ image: '', href: '/shop', alt: '' })
                  toast.success('প্রমো ব্যানার স্লট যোগ হয়েছে — ছবি আপলোড করুন')
                }}
                className="flex items-center gap-2 rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
              >
                <Plus size={16} /> প্রমো ব্যানার যোগ করুন
              </button>
            </div>
            <div className="space-y-4">
              {(Array.isArray(settings.siteContent?.promoBanners) ? settings.siteContent.promoBanners : []).map((banner) => (
                <div key={banner.id} className="border rounded overflow-hidden">
                  {banner.image ? (
                    <img src={banner.image} alt={banner.alt || 'প্রমো ব্যানার'} className="w-full h-40 object-cover" />
                  ) : (
                    <div className="flex h-40 w-full items-center justify-center bg-gray-100 text-sm text-gray-400">
                      এখনো কোনো ছবি নেই
                    </div>
                  )}
                  <div className="p-3 space-y-2">
                    <ImageUpload
                      label="প্রমো ব্যানারের ছবি"
                      value={banner.image}
                      onChange={(val) => updatePromoBanner(banner.id, { image: val })}
                      width={1200}
                      height={480}
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <input type="text" value={banner.href || ''} onChange={(e) => updatePromoBanner(banner.id, { href: e.target.value })} className="px-2 py-1 border rounded text-sm" placeholder="লিংক (যেমন /shop)" />
                      <input type="text" value={banner.alt || ''} onChange={(e) => updatePromoBanner(banner.id, { alt: e.target.value })} className="px-2 py-1 border rounded text-sm" placeholder="Alt টেক্সট" />
                    </div>
                    <button
                      onClick={() => {
                        if (confirm('এই প্রমো ব্যানারটি মুছে ফেলবেন?')) {
                          deletePromoBanner(banner.id)
                          toast.success('প্রমো ব্যানার মুছে ফেলা হয়েছে')
                        }
                      }}
                      className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-800"
                    >
                      <Trash2 size={15} /> ব্যানার মুছুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {(Array.isArray(settings.siteContent?.promoBanners) ? settings.siteContent.promoBanners : []).length === 0 && (
              <p className="text-sm text-gray-500">কোনো প্রমো ব্যানার নেই। উপরে “প্রমো ব্যানার যোগ করুন” চাপুন।</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'footer' && (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-bold mb-4">ফুটার কনটেন্ট</h2>
          <div className="space-y-4 mb-4">
            <div>
              <label className="block text-sm font-medium mb-1">ফুটার পরিচিতি (ইংরেজি)</label>
              <textarea value={settings.siteContent?.footerAbout || ''} onChange={(e) => updateSiteContent({ footerAbout: e.target.value })} className="w-full px-3 py-2 border rounded" rows={4} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">ফুটার পরিচিতি (বাংলা)</label>
              <textarea value={settings.siteContent?.footerAbout_bn || ''} onChange={(e) => updateSiteContent({ footerAbout_bn: e.target.value })} className="w-full px-3 py-2 border rounded" rows={4} placeholder="বাংলায় দেখাতে চাইলে এখানে লিখুন" />
              <p className="mt-1 text-xs text-gray-500">খালি রাখলে বাংলা মোডে ইংরেজি লেখাটাই দেখাবে।</p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">কপিরাইট লেখা (ইংরেজি)</label>
              <input type="text" value={settings.siteContent?.footerCopyright || ''} onChange={(e) => updateSiteContent({ footerCopyright: e.target.value })} placeholder="© 2026 Kinile.com. All rights reserved." className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">কপিরাইট লেখা (বাংলা)</label>
              <input type="text" value={settings.siteContent?.footerCopyrightBn || ''} onChange={(e) => updateSiteContent({ footerCopyrightBn: e.target.value })} placeholder="© ২০২৬ Kinile.com। সর্বস্বত্ব সংরক্ষিত।" className="w-full px-3 py-2 border rounded" />
              <p className="mt-1 text-xs text-gray-500">খালি রাখলে বাংলা মোডে ইংরেজি লেখাটাই দেখাবে।</p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">নিউজলেটার লেখা (ইংরেজি)</label>
              <input type="text" value={settings.siteContent?.newsletterText || ''} onChange={(e) => updateSiteContent({ newsletterText: e.target.value })} className="w-full px-3 py-2 border rounded" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">নিউজলেটার লেখা (বাংলা)</label>
              <input type="text" value={settings.siteContent?.newsletterTextBn || ''} onChange={(e) => updateSiteContent({ newsletterTextBn: e.target.value })} placeholder="নতুন অফার ও পণ্যের খবর পেতে সাবস্ক্রাইব করুন" className="w-full px-3 py-2 border rounded" />
              <p className="mt-1 text-xs text-gray-500">খালি রাখলে বাংলা মোডে ইংরেজি লেখাটাই দেখাবে।</p>
            </div>
          </div>
        </div>
      )}

      {showHeroModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">{editingHero ? 'স্লাইড এডিট' : 'স্লাইড যোগ করুন'}</h2>
            <form onSubmit={handleHeroSubmit} className="space-y-4">
              <ImageUpload
                label="হিরো ছবি"
                value={heroForm.image}
                onChange={(val) => setHeroForm({ ...heroForm, image: val })}
                width={1400}
                height={600}
              />
              <div>
                <label className="block text-sm font-medium mb-1">লিংক (href)</label>
                <input type="text" value={heroForm.href} onChange={(e) => setHeroForm({ ...heroForm, href: e.target.value })} className="w-full px-3 py-2 border rounded" placeholder="/shop" />
                <p className="mt-1 text-xs text-gray-500">সাইটের ভেতরের লিংক দিন — যেমন /shop, /offer বা /brand/নাম।</p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Alt টেক্সট</label>
                <input type="text" value={heroForm.alt} onChange={(e) => setHeroForm({ ...heroForm, alt: e.target.value })} className="w-full px-3 py-2 border rounded" />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700">সেভ করুন</button>
                <button type="button" onClick={() => { setShowHeroModal(false); setEditingHero(null) }} className="flex-1 bg-gray-300 py-2 rounded hover:bg-gray-400">বাতিল</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminSiteContent
