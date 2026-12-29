import { useCallback, useEffect, useState } from 'react'
import { useSettings } from '../../context/SettingsContext'
import { useProducts } from '../../context/ProductsContext'
import {
  BadgeCheck,
  Bell,
  CloudUpload,
  Edit2,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  Megaphone,
  PanelBottom,
  Plus,
  Settings,
  Share2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import ImageUpload from '../../components/admin/ImageUpload'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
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
  AdminSectionHeader,
  AdminStatCard,
} from '../../components/admin/AdminUI'
import SiteBrand from '../../components/SiteBrand'
import { containsDataUrl, migrateDataUrls } from '../../services/media'
import { getStaged, hasStaged, readLocal, saveStore, stageStore } from '../../services/store'
import { getSupabase } from '../../lib/supabase'
import { DEFAULT_PRODUCT_FLAGS } from '../../utils/productFlags'
import { buildMessage, DEMO_ORDER } from '../../../shared/whatsapp-message.js'
import { PROMO_FIT_DEFAULT, normalizePromoFit } from '../../../shared/promo-fit.js'

const WHATSAPP_DEMO_MESSAGE = buildMessage(DEMO_ORDER)

const FLAG_HINTS = {
  offered: 'আগের দাম বর্তমান দামের চেয়ে বেশি হলে এই ফ্ল্যাগে পণ্য দেখাবে',
  best: '“শীর্ষ পণ্যে দেখান” টিক থাকলে বা Best Selling ব্যাজ থাকলে দেখাবে',
  new: 'New Arrival ব্যাজ থাকলে দেখাবে',
  organic: 'Organic ব্যাজ বা organic ক্যাটাগরি থাকলে দেখাবে',
  premium: 'Premium ব্যাজ থাকলে দেখাবে',
  inStock: 'স্টক ০-এর বেশি হলে দেখাবে',
}

const TABS = [
  { key: 'general', label: 'সাধারণ সেটিংস', icon: Settings },
  { key: 'social', label: 'সোশ্যাল লিংক', icon: Share2 },
  { key: 'cta', label: 'হোম CTA ব্যানার', icon: Megaphone },
  { key: 'whybuy', label: 'কেন আমাদের কাছ থেকে কিনবেন', icon: BadgeCheck },
  { key: 'hero', label: 'হিরো স্লাইডার', icon: ImageIcon },
  { key: 'banners', label: 'ব্যানার', icon: LayoutGrid },
  { key: 'flags', label: 'পণ্যের ফ্ল্যাগ', icon: SlidersHorizontal },
  { key: 'footer', label: 'ফুটার', icon: PanelBottom },
  { key: 'notifications', label: 'নতুন অর্ডার নোটিফিকেশন (ডেমো)', icon: Bell },
]

const ImageSizeNote = () => (
  <details className="group rounded-xl border border-blue-100 bg-blue-50/70 p-4">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-blue-900">
      <span>ছবির সাইজ (আপলোডে স্বয়ংক্রিয় ঠিক হয়)</span>
      <span className="text-xs font-normal text-blue-700 group-open:hidden">দেখুন</span>
      <span className="hidden text-xs font-normal text-blue-700 group-open:inline">লুকান</span>
    </summary>
    <p className="mt-2 text-xs text-blue-800">
      যেকোনো সাইজের ছবি আপলোড করলেও নিচের সাইজে অটো রিসাইজ/ক্রপ হয়ে সেভ হবে।
    </p>
    <div className="mt-3 grid grid-cols-1 gap-1.5 text-[12px] text-blue-900 sm:grid-cols-2 lg:grid-cols-3">
      <span>• সাইট লোগো — <b>400 × 100</b> (ভেতরে ফিট)</span>
      <span>• হিরো স্লাইড — <b>1400 × 600</b> (৭:৩)</span>
      <span>• সাইড ব্যানার — <b>600 × 340</b></span>
      <span>• প্রমো ব্যানার — <b>সর্বোচ্চ ১৬০০ px চওড়া</b> (অনুপাত ঠিক থাকে)</span>
      <span>• ক্যাটাগরি আইকন — <b>400 × 400</b> (ভেতরে ফিট)</span>
      <span>• পণ্যের ছবি — <b>800 × 800</b></span>
      <span>• ব্র্যান্ড লোগো — <b>320 × 100</b> (ভেতরে ফিট)</span>
    </div>
  </details>
)

const AdminSiteContent = () => {
  const {
    settings,
    saveSettingsNow,
    updateSettings,
    updateSiteContent,
    updateHeroSlide,
    addHeroSlide,
    deleteHeroSlide,
    updateSideBanner,
    deleteSideBanner,
    addSideBanner,
    updatePromoBanner,
    deletePromoBanner,
    addPromoBanner,
  } = useSettings()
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

  const closeHeroModal = () => {
    setShowHeroModal(false)
    setEditingHero(null)
    setHeroForm({ image: '', href: '', alt: '' })
  }

  const handleHeroSubmit = (e) => {
    e.preventDefault()
    if (!heroForm.image) {
      toast.error('একটি ছবি যোগ করুন')
      return
    }
    if (editingHero) {
      updateHeroSlide(editingHero.id, { ...heroForm })
      toast.success('হিরো স্লাইড আপডেট হয়েছে — সেভ করতে ভুলবেন না')
    } else {
      addHeroSlide({ ...heroForm })
      toast.success('হিরো স্লাইড যোগ হয়েছে — সেভ করতে ভুলবেন না')
    }
    closeHeroModal()
  }

  const sendTestWhatsApp = async () => {
    const supabase = await getSupabase().catch(() => null)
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

  const heroSlides = Array.isArray(settings.siteContent?.heroSlides)
    ? settings.siteContent.heroSlides
    : []
  const sideBanners = Array.isArray(settings.siteContent?.sideBanners)
    ? settings.siteContent.sideBanners
    : []
  const promoBanners = Array.isArray(settings.siteContent?.promoBanners)
    ? settings.siteContent.promoBanners
    : []

  // Keep empty inputs editable while typing; the storefront fills blanks from
  // the default labels (see normalizeProductFlags).
  const savedFlags = Array.isArray(settings.productFlags) ? settings.productFlags : []
  const productFlags = DEFAULT_PRODUCT_FLAGS.map((def) => {
    const found = savedFlags.find((item) => item && item.id === def.id)
    if (!found) return { ...def }
    return {
      id: def.id,
      en: typeof found.en === 'string' ? found.en : def.en,
      bn: typeof found.bn === 'string' ? found.bn : def.bn,
      enabled: found.enabled !== false,
    }
  })
  const enabledFlagCount = productFlags.filter((flag) => flag.enabled !== false).length

  const updateProductFlag = (id, patch) => {
    updateSettings({
      productFlags: productFlags.map((flag) =>
        flag.id === id ? { ...flag, ...patch } : flag
      ),
    })
  }

  const resetProductFlags = () => {
    updateSettings({ productFlags: DEFAULT_PRODUCT_FLAGS.map((flag) => ({ ...flag })) })
    toast.success('ডিফল্ট ফ্ল্যাগ ফিরিয়ে আনা হয়েছে — সেভ করতে ভুলবেন না')
  }

  const bannerCount =
    ['shop', 'offer', 'brands'].filter((key) => Boolean(settings.pageBanners?.[key])).length +
    sideBanners.length +
    promoBanners.length
  const socialLinked = [settings.facebook, settings.instagram, settings.youtube].filter((value) =>
    String(value || '').trim()
  ).length

  return (
    <div className="pb-10">
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />

      <AdminPageHeader
        icon={Globe}
        title="সাইট কনটেন্ট"
        description="ব্র্যান্ডিং, সোশ্যাল, হোম সেকশন, ব্যানার, ফুটার ও নোটিফিকেশন — উপরের ট্যাব থেকে আলাদা আলাদা পরিচালনা করুন"
      />

      {/* At-a-glance cards — click to jump to the matching tab */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          icon={ImageIcon}
          tone="blue"
          label="হিরো স্লাইড"
          value={heroSlides.length.toLocaleString('en-US')}
          hint="হোম পেজের বড় স্লাইডার"
          active={activeTab === 'hero'}
          onClick={() => setActiveTab('hero')}
        />
        <AdminStatCard
          icon={LayoutGrid}
          tone="purple"
          label="ব্যানার"
          value={bannerCount.toLocaleString('en-US')}
          hint="পেজ · সাইড · প্রমো"
          active={activeTab === 'banners'}
          onClick={() => setActiveTab('banners')}
        />
        <AdminStatCard
          icon={Share2}
          tone="green"
          label="সোশ্যাল লিংক"
          value={socialLinked.toLocaleString('en-US')}
          hint="যুক্ত আছে"
          active={activeTab === 'social'}
          onClick={() => setActiveTab('social')}
        />
        <AdminStatCard
          icon={Bell}
          tone="amber"
          label="নোটিফিকেশন"
          value="টেস্ট"
          hint="WhatsApp / Telegram যাচাই"
          active={activeTab === 'notifications'}
          onClick={() => setActiveTab('notifications')}
        />
      </div>

      {/* Section tabs */}
      <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-sm">
        <div
          role="tablist"
          aria-label="সাইট কনটেন্ট সেকশন"
          className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-4"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.key
            const badge =
              tab.key === 'hero'
                ? heroSlides.length
                : tab.key === 'banners'
                  ? bannerCount
                  : tab.key === 'flags'
                    ? enabledFlagCount
                    : null
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`site-tab-${tab.key}`}
                aria-selected={active}
                aria-controls={`site-panel-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-semibold leading-snug transition ${
                  active
                    ? 'bg-[#EF4A23] text-white shadow-sm'
                    : 'text-gray-600 hover:bg-orange-50 hover:text-gray-900'
                }`}
              >
                <Icon size={16} className="shrink-0" />
                <span className="text-center">{tab.label}</span>
                {badge !== null ? (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold leading-none ${
                      active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      {activeTab === 'general' && (
        <div
          role="tabpanel"
          id="site-panel-general"
          aria-labelledby="site-tab-general"
          className="space-y-5"
        >
          {needsCleanup && (
            <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                    <CloudUpload size={18} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-amber-900">
                      ছবির স্টোরেজ পরিষ্কার করুন
                    </p>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-amber-800">
                      পুরোনো ছবিগুলো base64 হিসেবে সেটিংস, পণ্য ও ক্যাটাগরির ভেতরে আছে, তাই
                      সাইট ও localStorage ভারী হচ্ছে। একবার চাপলে সব ছবি Supabase Storage-এ
                      চলে যাবে এবং হালকা URL দিয়ে বদলে যাবে। নতুন আপলোডও এখন সরাসরি
                      Storage-এ যাবে।
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={migrateImages}
                  disabled={migrating}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                >
                  <CloudUpload size={16} />
                  {migrating ? 'সরানো হচ্ছে…' : 'ছবি Storage-এ সরান'}
                </button>
              </div>
            </div>
          )}

          <AdminPanel padded>
            <AdminSectionHeader
              title="ব্র্যান্ড ও পরিচয়"
              description="সাইটের নাম, লোগো, ট্যাগলাইন ও সার্চ ইঞ্জিনের বিবরণ"
            />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-100 bg-gradient-to-r from-orange-50/70 via-white to-blue-50/60 px-4 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  লাইভ প্রিভিউ
                </p>
                <div className="mt-2 inline-flex max-w-full items-center rounded-xl bg-white px-3.5 py-2.5 shadow-sm ring-1 ring-gray-100">
                  <SiteBrand
                    markClass="h-9"
                    nameClass="text-xl font-extrabold leading-none tracking-tight"
                  />
                </div>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-gray-500">
                  {settings.siteTagline_bn ||
                    settings.siteTagline ||
                    'ট্যাগলাইন এখানে দেখা যাবে'}
                </p>
              </div>
              <div className="max-w-xs rounded-lg border border-gray-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-gray-500">
                <span className="font-semibold text-gray-700">লোগো টিপ:</span> ট্রান্সপারেন্ট
                PNG/SVG দিলে ডার্ক ফুটারেও পরিষ্কার দেখাবে।
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={ADMIN_LABEL_CLASS}>সাইটের নাম</label>
                <input
                  type="text"
                  value={settings.siteName}
                  onChange={(e) => updateSettings({ siteName: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>ট্যাগলাইন (ইংরেজি)</label>
                <input
                  type="text"
                  value={settings.siteTagline ?? ''}
                  onChange={(e) => updateSettings({ siteTagline: e.target.value })}
                  placeholder="Your Ultimate Choice for Life"
                  className={ADMIN_INPUT_CLASS}
                />
                <p className="mt-1 text-xs text-gray-500">
                  ডেস্কটপে লোগোর নিচে দেখানো হয়। খালি রাখলে দেখাবে না।
                </p>
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>ট্যাগলাইন (বাংলা)</label>
                <input
                  type="text"
                  value={settings.siteTagline_bn ?? ''}
                  onChange={(e) => updateSettings({ siteTagline_bn: e.target.value })}
                  placeholder="লোগোর নিচে দেখানো বাংলা ট্যাগলাইন"
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div className="md:col-span-2">
                <label className={ADMIN_LABEL_CLASS}>SEO বিবরণ (সার্চ ইঞ্জিনের জন্য)</label>
                <input
                  type="text"
                  value={settings.siteDescription ?? ''}
                  onChange={(e) => updateSettings({ siteDescription: e.target.value })}
                  placeholder="কিচেন ও হোম অ্যাপ্লায়েন্স, ইলেকট্রনিকস, লাইফস্টাইল পণ্য ও শোপিস — দ্রুত হোম ডেলিভারিসহ বাংলাদেশে অনলাইনে কিনুন।"
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div className="md:col-span-2 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 p-4">
                <ImageUpload
                  label="সাইট লোগো"
                  value={settings.siteLogo || ''}
                  onChange={(val) => updateSettings({ siteLogo: val })}
                  width={400}
                  height={100}
                  fit="contain"
                />
              </div>
            </div>
          </AdminPanel>

          <AdminPanel padded>
            <AdminSectionHeader
              title="যোগাযোগ ও ঠিকানা"
              description="ফুটার, হেল্পলাইন, হোয়াটসঅ্যাপ ও অর্ডার কলের জন্য দেখানো হবে"
            />
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={ADMIN_LABEL_CLASS}>ইমেইল</label>
                <input
                  type="email"
                  value={settings.siteEmail}
                  onChange={(e) => updateSettings({ siteEmail: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>ফোন</label>
                <input
                  type="text"
                  value={settings.sitePhone}
                  onChange={(e) => updateSettings({ sitePhone: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>হোয়াটসঅ্যাপ নম্বর</label>
                <input
                  type="text"
                  value={settings.whatsappNumber}
                  onChange={(e) => updateSettings({ whatsappNumber: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>অর্ডারের জন্য কল নম্বর</label>
                <input
                  type="text"
                  value={settings.callOrderNumber || settings.sitePhone || ''}
                  onChange={(e) => updateSettings({ callOrderNumber: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div className="md:col-span-2">
                <label className={ADMIN_LABEL_CLASS}>ঠিকানা</label>
                <input
                  type="text"
                  value={settings.siteAddress}
                  onChange={(e) => updateSettings({ siteAddress: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
            </div>
          </AdminPanel>

          <AdminPanel padded>
            <AdminSectionHeader
              title="টপ বার"
              description="হেডারের একদম উপরে দেখানো ঘোষণা বার"
            />
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={ADMIN_LABEL_CLASS}>টপ বার লেখা (ইংরেজি)</label>
                <input
                  type="text"
                  value={settings.topBarText ?? ''}
                  onChange={(e) => updateSettings({ topBarText: e.target.value })}
                  placeholder="Free delivery on orders above ৳2,000"
                  className={ADMIN_INPUT_CLASS}
                />
                <p className="mt-1 text-xs leading-relaxed text-gray-500">
                  খালি রাখলে ডেলিভারি সেটিং থেকে ফ্রি ডেলিভারির লেখা নিজে থেকেই তৈরি হবে।
                  Delivery পেজে ফ্রি ডেলিভারির সীমা 0 (বন্ধ) থাকলে এখানে লেখা &quot;ফ্রি
                  ডেলিভারি&quot; সাইটে দেখানো হবে না।
                </p>
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>টপ বার লেখা (বাংলা)</label>
                <input
                  type="text"
                  value={settings.topBarText_bn ?? ''}
                  onChange={(e) => updateSettings({ topBarText_bn: e.target.value })}
                  placeholder="৳১,০০০ টাকার বেশি অর্ডারে ফ্রি ডেলিভারি"
                  className={ADMIN_INPUT_CLASS}
                />
                <p className="mt-1 text-xs leading-relaxed text-gray-500">
                  বাংলা মোডে এটি দেখাবে। খালি রাখলে ইংরেজি লেখাটাই ব্যবহার হবে।
                </p>
              </div>
            </div>
          </AdminPanel>

        </div>
      )}

      {activeTab === 'social' && (
        <div
          role="tabpanel"
          id="site-panel-social"
          aria-labelledby="site-tab-social"
          className="space-y-5"
        >
        <AdminPanel padded>
          <AdminSectionHeader
            title="সোশ্যাল লিংক"
            description="ফুটারে আইকন হিসেবে দেখানো হবে; খালি রাখলে আইকন দেখাবে না"
          />
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={ADMIN_LABEL_CLASS}>ফেসবুক</label>
              <input
                type="text"
                value={settings.facebook}
                onChange={(e) => updateSettings({ facebook: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>ইনস্টাগ্রাম</label>
              <input
                type="text"
                value={settings.instagram}
                onChange={(e) => updateSettings({ instagram: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>ইউটিউব</label>
              <input
                type="text"
                value={settings.youtube}
                onChange={(e) => updateSettings({ youtube: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              />
            </div>
          </div>
        </AdminPanel>
        </div>
      )}

      {activeTab === 'cta' && (
        <div
          role="tabpanel"
          id="site-panel-cta"
          aria-labelledby="site-tab-cta"
          className="space-y-5"
        >
        <AdminPanel padded>
          <AdminSectionHeader
            title="হোম CTA ব্যানার"
            description='হোম পেজের নিচের কালো ব্যানার ("Everything for your home, in one place")। খালি রাখলে ডিফল্ট লেখা দেখাবে।'
          />
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className={ADMIN_LABEL_CLASS}>CTA শিরোনাম (ইংরেজি)</label>
              <input
                type="text"
                value={settings.siteContent?.ctaTitle ?? ''}
                onChange={(e) => updateSiteContent({ ctaTitle: e.target.value })}
                placeholder="Everything for your home, in one place"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>CTA শিরোনাম (বাংলা)</label>
              <input
                type="text"
                value={settings.siteContent?.ctaTitleBn ?? ''}
                onChange={(e) => updateSiteContent({ ctaTitleBn: e.target.value })}
                placeholder="ঘরের প্রয়োজনীয় সবকিছু, এক জায়গায়"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>CTA উপ-শিরোনাম (ইংরেজি)</label>
              <input
                type="text"
                value={settings.siteContent?.ctaSubtitle ?? ''}
                onChange={(e) => updateSiteContent({ ctaSubtitle: e.target.value })}
                placeholder="Free delivery on orders above ৳2,000 · Cash on delivery available"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>CTA উপ-শিরোনাম (বাংলা)</label>
              <input
                type="text"
                value={settings.siteContent?.ctaSubtitleBn ?? ''}
                onChange={(e) => updateSiteContent({ ctaSubtitleBn: e.target.value })}
                placeholder="৳২,০০০ টাকার বেশি অর্ডারে ফ্রি ডেলিভারি"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>বাটনের লেখা (ইংরেজি)</label>
              <input
                type="text"
                value={settings.siteContent?.ctaButton ?? ''}
                onChange={(e) => updateSiteContent({ ctaButton: e.target.value })}
                placeholder="Shop Now"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>বাটনের লেখা (বাংলা)</label>
              <input
                type="text"
                value={settings.siteContent?.ctaButtonBn ?? ''}
                onChange={(e) => updateSiteContent({ ctaButtonBn: e.target.value })}
                placeholder="এখনই কিনুন"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div className="md:col-span-2">
              <label className={ADMIN_LABEL_CLASS}>বাটনের লিংক</label>
              <input
                type="text"
                value={settings.siteContent?.ctaHref ?? ''}
                onChange={(e) => updateSiteContent({ ctaHref: e.target.value })}
                placeholder="/shop"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-gray-500">
            CTA-তে ফ্রি ডেলিভারির অঙ্ক লেখা থাকলে সেটি Delivery পেজের সীমার সাথে মিলিয়ে
            দেখানো হয়। সীমা 0 (বন্ধ) থাকলে ফ্রি ডেলিভারির দাবি বাদ দিয়ে শুধু &quot;ক্যাশ অন
            ডেলিভারি&quot; দেখাবে।
          </p>
        </AdminPanel>
        </div>
      )}

      {activeTab === 'whybuy' && (
        <div
          role="tabpanel"
          id="site-panel-whybuy"
          aria-labelledby="site-tab-whybuy"
          className="space-y-5"
        >
        <AdminPanel padded>
          <AdminSectionHeader
            title="পণ্যের পেজ — “কেন আমাদের কাছ থেকে কিনবেন”"
            description="পণ্যের বিবরণ ট্যাবে ডান পাশের ছোট কার্ডটি এখান থেকে বদলাতে পারবেন। কোনো লেখা খালি রাখলে সেখানে ডিফল্ট লেখা দেখাবে।"
          />
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className={ADMIN_LABEL_CLASS}>শিরোনাম (ইংরেজি)</label>
              <input
                type="text"
                value={settings.siteContent?.whyBuyTitle ?? ''}
                onChange={(e) => updateSiteContent({ whyBuyTitle: e.target.value })}
                placeholder="Why buy from us"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL_CLASS}>শিরোনাম (বাংলা)</label>
              <input
                type="text"
                value={settings.siteContent?.whyBuyTitleBn ?? ''}
                onChange={(e) => updateSiteContent({ whyBuyTitleBn: e.target.value })}
                placeholder="কেন আমাদের কাছ থেকে কিনবেন"
                className={ADMIN_INPUT_CLASS}
              />
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {whyBuyPoints.map((point, index) => (
              <div
                key={index}
                className="grid grid-cols-1 gap-2 rounded-xl border border-gray-200 bg-gray-50/70 p-3 md:grid-cols-[1fr_1fr_auto]"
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
                    className={ADMIN_INPUT_CLASS}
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
                    className={ADMIN_INPUT_CLASS}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeWhyBuyPoint(index)}
                  className="inline-flex h-9 w-9 items-center justify-center self-end rounded-lg text-red-600 transition hover:bg-red-50 md:justify-self-end"
                  title="এই পয়েন্টটি মুছুন"
                  aria-label={`পয়েন্ট ${index + 1} মুছুন`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {whyBuyPoints.length === 0 && (
              <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-3 text-sm text-gray-500">
                কোনো পয়েন্ট নেই — সাইটে ডিফল্ট ৪টি পয়েন্ট দেখাবে। নিচের বাটনে চাপ দিয়ে যোগ করুন।
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={addWhyBuyPoint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
            >
              <Plus size={15} /> নতুন পয়েন্ট যোগ করুন
            </button>
            <button
              type="button"
              onClick={resetWhyBuyPoints}
              className="text-xs font-medium text-[#EF4A23] hover:underline"
            >
              ডিফল্ট লেখা ফিরিয়ে আনুন
            </button>
            <span className="text-xs text-gray-500">
              পরিবর্তন লাইভ হবে সেভ বাটনে চাপলে।
            </span>
          </div>
        </AdminPanel>
        </div>
      )}

      {activeTab === 'hero' && (
        <div
          role="tabpanel"
          id="site-panel-hero"
          aria-labelledby="site-tab-hero"
          className="space-y-4"
        >
          <ImageSizeNote />
          <AdminSectionHeader
            title="হিরো স্লাইডার"
            description="হোম পেজের বড় স্লাইডার ছবি, লিংক ও Alt টেক্সট"
            actions={
              <button
                type="button"
                onClick={() => {
                  setEditingHero(null)
                  setHeroForm({ image: '', href: '', alt: '' })
                  setShowHeroModal(true)
                }}
                className={ADMIN_BTN_PRIMARY}
              >
                <Plus size={17} /> স্লাইড যোগ করুন
              </button>
            }
          />
          {heroSlides.length === 0 ? (
            <AdminPanel>
              <AdminEmptyState
                icon={ImageIcon}
                title="এখনো কোনো স্লাইড যোগ করা হয়নি"
                description="“স্লাইড যোগ করুন” চেপে প্রথম হিরো স্লাইড তৈরি করুন।"
              />
            </AdminPanel>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {heroSlides.map((slide, index) => (
                <AdminPanel
                  key={slide.id}
                  className="overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative">
                    {slide.image ? (
                      <img
                        src={slide.image}
                        alt={slide.alt || 'হিরো স্লাইড'}
                        className="h-44 w-full object-cover sm:h-48"
                      />
                    ) : (
                      <div className="flex h-44 w-full items-center justify-center bg-gray-100 text-sm text-gray-400 sm:h-48">
                        কোনো ছবি নেই
                      </div>
                    )}
                    <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white">
                      স্লাইড {index + 1}
                    </span>
                  </div>
                  <div className="p-4">
                    <p className="text-sm text-gray-600">
                      লিংক: <span data-no-i18n>{slide.href || '—'}</span>
                    </p>
                    <p className="mt-1 text-sm text-gray-600">
                      Alt টেক্সট: <span data-no-i18n>{slide.alt || '—'}</span>
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingHero(slide)
                          setHeroForm({
                            image: slide.image || '',
                            href: slide.href || '',
                            alt: slide.alt || '',
                          })
                          setShowHeroModal(true)
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
                      >
                        <Edit2 size={14} /> এডিট
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm('এই স্লাইডটি মুছে ফেলবেন?')) {
                            deleteHeroSlide(slide.id)
                            toast.success('স্লাইড মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                      >
                        <Trash2 size={14} /> মুছুন
                      </button>
                    </div>
                  </div>
                </AdminPanel>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'banners' && (
        <div
          role="tabpanel"
          id="site-panel-banners"
          aria-labelledby="site-tab-banners"
          className="space-y-5"
        >
          <ImageSizeNote />

          <AdminPanel padded>
            <AdminSectionHeader
              title="পেজ ব্যানার"
              description="Shop/ক্যাটাগরি, Offer Zone ও Brands পেজের উপরের বড় ব্যানার। প্রতিটি পেজের জন্য আলাদা ছবি দিতে পারবেন। ছবি না দিলে ব্যানারটি শুধু কালো ব্যাকগ্রাউন্ডে শিরোনামসহ দেখাবে — কোনো ডেমো ছবি বসবে না।"
            />
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <ImageUpload
                label="Shop / ক্যাটাগরি ব্যানার"
                value={settings.pageBanners?.shop || ''}
                onChange={(val) =>
                  updateSettings({ pageBanners: { ...(settings.pageBanners || {}), shop: val } })
                }
                width={1400}
                height={400}
                fit="cover"
              />
              <ImageUpload
                label="Offer Zone ব্যানার"
                value={settings.pageBanners?.offer || ''}
                onChange={(val) =>
                  updateSettings({ pageBanners: { ...(settings.pageBanners || {}), offer: val } })
                }
                width={1400}
                height={400}
                fit="cover"
              />
              <ImageUpload
                label="Brands পেজের ব্যানার"
                value={settings.pageBanners?.brands || ''}
                onChange={(val) =>
                  updateSettings({ pageBanners: { ...(settings.pageBanners || {}), brands: val } })
                }
                width={1400}
                height={400}
                fit="cover"
              />
            </div>
          </AdminPanel>

          <AdminPanel padded>
            <AdminSectionHeader
              title="সাইড ব্যানার"
              description="হোম পেজের পাশে দেখানো ছোট ব্যানার"
              actions={
                <button
                  type="button"
                  onClick={() => {
                    addSideBanner({ image: '', href: '/shop', alt: '' })
                    toast.success(
                      'সাইড ব্যানার স্লট যোগ হয়েছে — ছবি আপলোড করুন, তারপর সেভ করুন'
                    )
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
                >
                  <Plus size={15} /> সাইড ব্যানার যোগ করুন
                </button>
              }
            />
            {sideBanners.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-sm text-gray-500">
                কোনো সাইড ব্যানার নেই। উপরে “সাইড ব্যানার যোগ করুন” চাপুন।
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {sideBanners.map((banner) => (
                  <div
                    key={banner.id}
                    className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/40 p-3.5"
                  >
                    <ImageUpload
                      label="সাইড ব্যানারের ছবি"
                      value={banner.image}
                      onChange={(val) => updateSideBanner(banner.id, { image: val })}
                      width={600}
                      height={340}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={banner.href || ''}
                        onChange={(e) => updateSideBanner(banner.id, { href: e.target.value })}
                        className={ADMIN_INPUT_CLASS}
                        placeholder="লিংক (যেমন /shop)"
                        aria-label="সাইড ব্যানারের লিংক"
                      />
                      <input
                        type="text"
                        value={banner.alt || ''}
                        onChange={(e) => updateSideBanner(banner.id, { alt: e.target.value })}
                        className={ADMIN_INPUT_CLASS}
                        placeholder="Alt টেক্সট"
                        aria-label="সাইড ব্যানারের Alt টেক্সট"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm('এই সাইড ব্যানারটি মুছে ফেলবেন?')) {
                          deleteSideBanner(banner.id)
                          toast.success('সাইড ব্যানার মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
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
          </AdminPanel>

          <AdminPanel padded>
            <AdminSectionHeader
              title="প্রমো ব্যানার"
              description="হোম পেজের প্রমো স্ট্রিপে দেখানো চওড়া ব্যানার"
              actions={
                <button
                  type="button"
                  onClick={() => {
                    addPromoBanner({ image: '', href: '/shop', alt: '' })
                    toast.success(
                      'প্রমো ব্যানার স্লট যোগ হয়েছে — ছবি আপলোড করুন, তারপর সেভ করুন'
                    )
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
                >
                  <Plus size={15} /> প্রমো ব্যানার যোগ করুন
                </button>
              }
            />
            <div className="mt-4 space-y-3">
              <PromoFitControl
                value={normalizePromoFit(settings.siteContent?.promoFit ?? PROMO_FIT_DEFAULT)}
                onChange={(val) => updateSiteContent({ promoFit: normalizePromoFit(val) })}
              />
              <PromoHeightControl
                value={settings.siteContent?.promoHeight}
                onChange={(val) => updateSiteContent({ promoHeight: val })}
                disabled={normalizePromoFit(settings.siteContent?.promoFit ?? PROMO_FIT_DEFAULT) === 'auto'}
              />
            </div>
            {promoBanners.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-sm text-gray-500">
                কোনো প্রমো ব্যানার নেই। উপরে “প্রমো ব্যানার যোগ করুন” চাপুন।
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {promoBanners.map((banner) => (
                  <div
                    key={banner.id}
                    className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/40 p-3.5"
                  >
                    <ImageUpload
                      label="প্রমো ব্যানারের ছবি"
                      value={banner.image}
                      onChange={(val) => updatePromoBanner(banner.id, { image: val })}
                      maxWidth={1600}
                      maxHeight={800}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={banner.href || ''}
                        onChange={(e) => updatePromoBanner(banner.id, { href: e.target.value })}
                        className={ADMIN_INPUT_CLASS}
                        placeholder="লিংক (যেমন /shop)"
                        aria-label="প্রমো ব্যানারের লিংক"
                      />
                      <input
                        type="text"
                        value={banner.alt || ''}
                        onChange={(e) => updatePromoBanner(banner.id, { alt: e.target.value })}
                        className={ADMIN_INPUT_CLASS}
                        placeholder="Alt টেক্সট"
                        aria-label="প্রমো ব্যানারের Alt টেক্সট"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm('এই প্রমো ব্যানারটি মুছে ফেলবেন?')) {
                          deletePromoBanner(banner.id)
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
          </AdminPanel>
        </div>
      )}

      {activeTab === 'flags' && (
        <div
          role="tabpanel"
          id="site-panel-flags"
          aria-labelledby="site-tab-flags"
          className="space-y-5"
        >
          <AdminPanel padded>
            <AdminSectionHeader
              title="শপ পেজের Product Flag ফিল্টার"
              description="শপ পেজের Product Flag সেকশনে কোন ফিল্টারগুলো দেখাবে আর তাদের নাম কী হবে তা এখান থেকে ঠিক করুন। কোনো ফ্ল্যাগ বন্ধ করলে সেটি শপ পেজে আর দেখাবে না।"
              actions={
                <button
                  type="button"
                  onClick={resetProductFlags}
                  className={ADMIN_BTN_SECONDARY}
                >
                  ডিফল্ট নাম ফিরিয়ে আনুন
                </button>
              }
            />
            <div className="mt-4 space-y-3">
              {productFlags.map((flag) => {
                const enabled = flag.enabled !== false
                return (
                  <div
                    key={flag.id}
                    className="rounded-xl border border-gray-200 bg-gray-50/40 p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-800">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            updateProductFlag(flag.id, { enabled: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-gray-300 accent-[#EF4A23]"
                        />
                        {flag.en || flag.bn || flag.id}
                      </label>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          enabled
                            ? 'bg-green-50 text-green-700'
                            : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {enabled ? 'চালু' : 'বন্ধ'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {FLAG_HINTS[flag.id] || 'এই ফ্ল্যাগের শর্ত অনুযায়ী পণ্য দেখাবে'}
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className={ADMIN_LABEL_CLASS}>ইংরেজি নাম</label>
                        <input
                          type="text"
                          value={flag.en}
                          onChange={(e) => updateProductFlag(flag.id, { en: e.target.value })}
                          className={ADMIN_INPUT_CLASS}
                          placeholder={DEFAULT_PRODUCT_FLAGS.find((f) => f.id === flag.id)?.en || ''}
                        />
                      </div>
                      <div>
                        <label className={ADMIN_LABEL_CLASS}>বাংলা নাম</label>
                        <input
                          type="text"
                          value={flag.bn}
                          onChange={(e) => updateProductFlag(flag.id, { bn: e.target.value })}
                          className={ADMIN_INPUT_CLASS}
                          placeholder={DEFAULT_PRODUCT_FLAGS.find((f) => f.id === flag.id)?.bn || ''}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="mt-3 text-xs text-gray-500">
              নাম ফাঁকা রাখলে ডিফল্ট নাম ব্যবহার হবে। পরিবর্তন সেভ করতে নিচের “সেভ করুন” চাপুন।
            </p>
          </AdminPanel>
        </div>
      )}

      {activeTab === 'footer' && (
        <div
          role="tabpanel"
          id="site-panel-footer"
          aria-labelledby="site-tab-footer"
          className="space-y-5"
        >
          <AdminPanel padded>
            <AdminSectionHeader
              title="ফুটার পরিচিতি ও কপিরাইট"
              description="ফুটারে সাইটের পরিচয় ও নিচের কপিরাইট লেখা"
            />
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={ADMIN_LABEL_CLASS}>ফুটার পরিচিতি (ইংরেজি)</label>
                <textarea
                  value={settings.siteContent?.footerAbout || ''}
                  onChange={(e) => updateSiteContent({ footerAbout: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                  rows={4}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>ফুটার পরিচিতি (বাংলা)</label>
                <textarea
                  value={settings.siteContent?.footerAbout_bn || ''}
                  onChange={(e) => updateSiteContent({ footerAbout_bn: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                  rows={4}
                  placeholder="বাংলায় দেখাতে চাইলে এখানে লিখুন"
                />
                <p className="mt-1 text-xs text-gray-500">
                  খালি রাখলে বাংলা মোডে ইংরেজি লেখাটাই দেখাবে।
                </p>
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>কপিরাইট লেখা (ইংরেজি)</label>
                <input
                  type="text"
                  value={settings.siteContent?.footerCopyright || ''}
                  onChange={(e) => updateSiteContent({ footerCopyright: e.target.value })}
                  placeholder="© 2026 Kinile.com. All rights reserved."
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>কপিরাইট লেখা (বাংলা)</label>
                <input
                  type="text"
                  value={settings.siteContent?.footerCopyrightBn || ''}
                  onChange={(e) => updateSiteContent({ footerCopyrightBn: e.target.value })}
                  placeholder="© ২০২৬ Kinile.com। সর্বস্বত্ব সংরক্ষিত।"
                  className={ADMIN_INPUT_CLASS}
                />
                <p className="mt-1 text-xs text-gray-500">
                  খালি রাখলে বাংলা মোডে ইংরেজি লেখাটাই দেখাবে।
                </p>
              </div>
            </div>
          </AdminPanel>

          <AdminPanel padded>
            <AdminSectionHeader
              title="নিউজলেটার স্ট্রিপ"
              description="ফুটারের উপরে ইমেইল সাবস্ক্রিপশন ফর্মের পাশে দেখানো লেখা"
            />
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className={ADMIN_LABEL_CLASS}>নিউজলেটার লেখা (ইংরেজি)</label>
                <input
                  type="text"
                  value={settings.siteContent?.newsletterText || ''}
                  onChange={(e) => updateSiteContent({ newsletterText: e.target.value })}
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ADMIN_LABEL_CLASS}>নিউজলেটার লেখা (বাংলা)</label>
                <input
                  type="text"
                  value={settings.siteContent?.newsletterTextBn || ''}
                  onChange={(e) => updateSiteContent({ newsletterTextBn: e.target.value })}
                  placeholder="নতুন অফার ও পণ্যের খবর পেতে সাবস্ক্রাইব করুন"
                  className={ADMIN_INPUT_CLASS}
                />
                <p className="mt-1 text-xs text-gray-500">
                  খালি রাখলে বাংলা মোডে ইংরেজি লেখাটাই দেখাবে।
                </p>
              </div>
            </div>
          </AdminPanel>
        </div>
      )}

      {activeTab === 'notifications' && (
        <div
          role="tabpanel"
          id="site-panel-notifications"
          aria-labelledby="site-tab-notifications"
          className="space-y-5"
        >
          <AdminPanel padded>
            <AdminSectionHeader
              title="নতুন অর্ডার নোটিফিকেশন (ডেমো)"
              description="নতুন অর্ডার এলে WhatsApp অথবা Telegram-এ নিচের মতো মেসেজ স্বয়ংক্রিয়ভাবে যাবে। নিচের বাটন দিয়ে এখনই একটি টেস্ট মেসেজ পাঠিয়ে দেখতে পারেন।"
            />
            <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 font-sans text-xs leading-relaxed text-gray-800 sm:text-sm">
              {WHATSAPP_DEMO_MESSAGE}
            </pre>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className={ADMIN_LABEL_CLASS}>টেস্ট নম্বর (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={testNumber}
                  onChange={(e) => setTestNumber(e.target.value)}
                  placeholder="খালি রাখলে সেটিংসের WhatsApp নম্বরে যাবে"
                  className={ADMIN_INPUT_CLASS}
                />
              </div>
              <button
                type="button"
                onClick={sendTestWhatsApp}
                disabled={testingWhatsApp}
                className={`${ADMIN_BTN_PRIMARY} bg-emerald-600 hover:bg-emerald-700`}
              >
                {testingWhatsApp ? 'পাঠানো হচ্ছে...' : 'টেস্ট নোটিফিকেশন পাঠান'}
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-gray-500">
              টেস্ট পাঠাতে Vercel-এ Telegram বট (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID) অথবা
              WhatsApp প্রোভাইডার (CallMeBot/Meta Cloud API) সেট থাকতে হবে।
            </p>
          </AdminPanel>

          <AdminPanel padded className="border-orange-100 bg-orange-50/40">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-[#EF4A23]">
                <Settings size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">কীভাবে কাজ করে</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  অর্ডার কনফার্ম হলে সিস্টেম আপনার WhatsApp নম্বর (Admin → সাইট কনটেন্ট →
                  সাধারণ → যোগাযোগ) অথবা Telegram চ্যাটে নতুন অর্ডারের সারসংক্ষেপ পাঠায়।
                  নম্বর বা টোকেন বদলালে অবশ্যই উপরের সেভ বাটনে চাপুন।
                </p>
              </div>
            </div>
          </AdminPanel>
        </div>
      )}

      <AdminModal
        open={showHeroModal}
        onClose={closeHeroModal}
        icon={ImageIcon}
        title={editingHero ? 'স্লাইড এডিট' : 'স্লাইড যোগ করুন'}
        subtitle="হিরো স্লাইডের ছবি, লিংক ও Alt টেক্সট দিন"
        maxWidth="max-w-md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeHeroModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="hero-slide-form" className={ADMIN_BTN_PRIMARY}>
              {editingHero ? 'আপডেট করুন' : 'সেভ করুন'}
            </button>
          </div>
        }
      >
        <form id="hero-slide-form" onSubmit={handleHeroSubmit} className="space-y-4">
          <ImageUpload
            label="হিরো ছবি"
            value={heroForm.image}
            onChange={(val) => setHeroForm({ ...heroForm, image: val })}
            width={1400}
            height={600}
          />
          <div>
            <label className={ADMIN_LABEL_CLASS}>লিংক (href)</label>
            <input
              type="text"
              value={heroForm.href}
              onChange={(e) => setHeroForm({ ...heroForm, href: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              placeholder="/shop"
            />
            <p className="mt-1 text-xs text-gray-500">
              সাইটের ভেতরের লিংক দিন — যেমন /shop, /offer বা /brand/নাম।
            </p>
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>Alt টেক্সট</label>
            <input
              type="text"
              value={heroForm.alt}
              onChange={(e) => setHeroForm({ ...heroForm, alt: e.target.value })}
              className={ADMIN_INPUT_CLASS}
            />
          </div>
        </form>
      </AdminModal>
    </div>
  )
}

export default AdminSiteContent
