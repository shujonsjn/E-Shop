import { ADMIN_LABEL_CLASS } from './AdminUI'
import { PROMO_FIT_OPTIONS, normalizePromoFit } from '../../../shared/promo-fit.js'

// Shared fit picker for the promo banner section. Saved in
// settings.siteContent.promoFit (default promo section) or homeLayout
// section.fit (extra promo sections) and applied on the home page.
const PromoFitControl = ({ value, onChange }) => {
  const fit = normalizePromoFit(value)
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
      <div>
        <label className={`${ADMIN_LABEL_CLASS} !mb-0`}>ব্যানারের ফিট</label>
        <p className="mt-0.5 text-xs text-gray-500">
          ছবি পুরো প্রস্থ ভরাট করবে নাকি ফিক্সড উচ্চতায় থাকবে, তা বেছে নিন
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="ব্যানারের ফিট">
        {PROMO_FIT_OPTIONS.map((option) => {
          const active = fit === option.value
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`rounded-lg border px-2.5 py-2 text-left transition ${
                active
                  ? 'border-[#EF4A23] bg-[#EF4A23] text-white shadow-sm'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              <span className="block text-xs font-semibold">{option.label}</span>
              <span
                className={`mt-0.5 block text-[10.5px] leading-4 ${
                  active ? 'text-white/85' : 'text-gray-500'
                }`}
              >
                {option.hint}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default PromoFitControl
