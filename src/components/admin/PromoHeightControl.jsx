import { ADMIN_LABEL_CLASS } from './AdminUI'

export const PROMO_HEIGHT_DEFAULT = 240
export const PROMO_HEIGHT_MIN = 120
export const PROMO_HEIGHT_MAX = 480

const PRESETS = [
  { label: 'ছোট', value: 160 },
  { label: 'মাঝারি', value: 240 },
  { label: 'বড়', value: 320 },
  { label: 'খুব বড়', value: 420 },
]

export const clampPromoHeight = (value) => {
  const num = Math.round(Number(value) || PROMO_HEIGHT_DEFAULT)
  return Math.min(PROMO_HEIGHT_MAX, Math.max(PROMO_HEIGHT_MIN, num))
}

// Shared height picker for the promo banner section. Saved in
// settings.siteContent.promoHeight and applied on the storefront home page.
// Not used by the "auto" fit mode (there the height follows the image ratio).
const PromoHeightControl = ({ value, onChange, disabled = false }) => {
  const height = clampPromoHeight(value)
  if (disabled) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-3.5">
        <label className={`${ADMIN_LABEL_CLASS} !mb-0 text-gray-500`}>প্রমো ব্যানারের উচ্চতা</label>
        <p className="mt-1 text-xs text-gray-500">
          “অটো” ফিটে উচ্চতা ছবির অনুপাত অনুযায়ী নিজে ঠিক হয়, তাই উচ্চতা বদলানোর দরকার নেই।
          ফিক্সড উচ্চতা চাইলে উপরে কভার / কনটেইন / ব্লার ফিল বেছে নিন।
        </p>
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className={`${ADMIN_LABEL_CLASS} !mb-0`}>প্রমো ব্যানারের উচ্চতা</label>
          <p className="mt-0.5 text-xs text-gray-500">
            ছোট বা বড় করে হোম পেজের প্রমো ব্যানারের উচ্চতা ঠিক করুন
          </p>
        </div>
        <span className="rounded-lg bg-white px-2.5 py-1 text-sm font-bold text-[#EF4A23] ring-1 ring-gray-200">
          {height} px
        </span>
      </div>
      <input
        type="range"
        min={PROMO_HEIGHT_MIN}
        max={PROMO_HEIGHT_MAX}
        step="10"
        value={height}
        onChange={(e) => onChange(clampPromoHeight(e.target.value))}
        className="mt-3 w-full accent-[#EF4A23]"
        aria-label="প্রমো ব্যানারের উচ্চতা"
      />
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {PRESETS.map((preset) => {
          const active = Math.abs(height - preset.value) < 10
          return (
            <button
              key={preset.value}
              type="button"
              onClick={() => onChange(preset.value)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                active
                  ? 'border-[#EF4A23] bg-[#EF4A23] text-white'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {preset.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default PromoHeightControl
