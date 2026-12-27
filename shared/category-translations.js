// Bangla names for the storefront category / sub-category taxonomy.
//
// Supplier feeds and older admin rows often stored the English name in
// `name_bn` (or left it empty), which made the Bangla menu show a confusing mix
// of Bangla and English. Keep one shared lookup so the storefront, admin panel
// and ResellerHub merge all produce the same bilingual labels.

export const CATEGORY_NAME_BN = Object.freeze({
  'general': 'সাধারণ',

  // Winter collection
  'winter collection': 'শীতকালীন কালেকশন',
  'hoodie': 'হুডি',
  'jacket': 'জ্যাকেট',
  'rib jacket': 'রিব জ্যাকেট',
  'sweatshirt': 'সোয়েটশার্ট',

  // Gadgets & electronics
  'gadget & electronics': 'গ্যাজেট ও ইলেকট্রনিক্স',
  'computer items': 'কম্পিউটার আইটেম',
  'content tool': 'কনটেন্ট টুল',
  'electronics': 'ইলেকট্রনিক্স',
  'fan items': 'ফ্যান আইটেম',
  'ip camera': 'আইপি ক্যামেরা',
  'mobile accessories': 'মোবাইল এক্সেসরিজ',
  'shaver & trimmer': 'শেভার ও ট্রিমার',
  'speaker': 'স্পিকার',

  // Men's fashion
  "men's fashion": 'পুরুষ ফ্যাশন',
  'mens fashion': 'পুরুষ ফ্যাশন',
  "men's accessories": 'পুরুষদের এক্সেসরিজ',
  'mens accessories': 'পুরুষদের এক্সেসরিজ',
  'shirts': 'শার্ট',

  // Women's fashion
  "women's fashion": 'নারী ফ্যাশন',
  'womens fashion': 'নারী ফ্যাশন',
  'body care': 'বডি কেয়ার',
  'borka and abaya': 'বোরকা ও আবায়া',
  'hair care': 'হেয়ার কেয়ার',
  'jewelry': 'জুয়েলারি',
  'jewellery': 'জুয়েলারি',
  'ladies drop shoulder t-shirt': 'লেডিজ ড্রপ শোল্ডার টি-শার্ট',
  'personal care': 'পার্সোনাল কেয়ার',
  'skin care': 'স্কিন কেয়ার',

  // Kids
  'kids': 'শিশু',
  'kids accessories': 'শিশুদের এক্সেসরিজ',
  'kids dress': 'শিশুদের পোশাক',
  'kids toys': 'শিশুদের খেলনা',
  'kids winter collection': 'শিশুদের শীতকালীন কালেকশন',

  // Home appliances
  'home appliances': 'হোম অ্যাপ্লায়েন্স',
  'electric iron': 'ইলেকট্রিক আয়রন',
  'fan': 'ফ্যান',
  'mkb': 'এমকেবি',
  'room comforter': 'রুম কমফোর্টার',
  'washing machine': 'ওয়াশিং মেশিন',
  'water purifier': 'ওয়াটার পিউরিফায়ার',
  'room heater': 'রুম হিটার',

  // Kitchen appliances
  'kitchen appliances': 'কিচেন অ্যাপ্লায়েন্স',
  'kitchen appliance': 'কিচেন অ্যাপ্লায়েন্স',
  'rice cooker': 'রাইস কুকার',
  'oven': 'ওভেন',
  'infrared/induction': 'ইনফ্রারেড/ইন্ডাকশন',
  'kettle': 'কেটলি',
  'blender & juicer': 'ব্লেন্ডার ও জুসার',
  'air fryer': 'এয়ার ফ্রায়ার',

  // TV & AV
  'tv & av': 'টিভি ও এভি',
  'sound system': 'সাউন্ড সিস্টেম',
  'television': 'টেলিভিশন',

  // AC & refrigeration
  'ac & refrigeration': 'এসি ও রেফ্রিজারেশন',
  'air conditioner': 'এয়ার কন্ডিশনার',
  'ice cream freezer': 'আইসক্রিম ফ্রিজার',
  'refrigerator': 'রেফ্রিজারেটর',

  // Cooling / lifestyle
  'cooling solution': 'কুলিং সলিউশন',
  'air cooler': 'এয়ার কুলার',
  'lifestyle & personal care': 'লাইফস্টাইল ও পার্সোনাল কেয়ার',
  'cctv': 'সিসিটিভি',
  'hair dryer': 'হেয়ার ড্রায়ার',
  'power bank': 'পাওয়ার ব্যাংক',
  'smart watch': 'স্মার্ট ওয়াচ',

  // Other collections
  'showpiece': 'শোপিস',
  'shoes': 'জুতা',
  'bags': 'ব্যাগ',
  'home & lifestyle': 'হোম ও লাইফস্টাইল',
  'daily essentials': 'দৈনন্দিন প্রয়োজনীয় পণ্য',
  'home accessories': 'হোম এক্সেসরিজ',
  'kitchen & dining': 'কিচেন ও ডাইনিং',
  'special products': 'বিশেষ পণ্য',
  'seasonal products': 'মৌসুমি পণ্য',
  'trending products': 'ট্রেন্ডিং পণ্য',
  'unique products': 'ইউনিক পণ্য',
})

const hasBengali = (value) => /[\u0980-\u09ff]/.test(value)

/**
 * Returns the Bangla label for a category name. An existing Bangla value
 * (typed by the admin) always wins; an English duplicate or empty value is
 * replaced with the shared translation when one exists.
 */
export const categoryNameBn = (name, current) => {
  const english = String(name || '').trim()
  const bangla = String(current || '').trim()
  if (bangla && bangla !== english && hasBengali(bangla)) return bangla
  const mapped = CATEGORY_NAME_BN[english.toLowerCase()]
  if (mapped) return mapped
  return bangla || english
}

/** Sub-category labels show both languages, e.g. "Mobile Accessories / মোবাইল এক্সেসরিজ". */
export const bilingualCategoryLabel = (name, current) => {
  const english = String(name || '').trim()
  const bangla = categoryNameBn(english, current)
  if (!english) return bangla
  if (!bangla || bangla === english) return english
  return `${english} / ${bangla}`
}
