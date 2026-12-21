import { useEffect, useState } from 'react'
import { useSettings } from '../../context/SettingsContext'
import { Plus, Edit2, Trash2, Truck, Clock3, Save } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
import {
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_ICON_BTN,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  AdminModal,
  AdminPageHeader,
  AdminPanel,
  AdminSectionHeader,
} from '../../components/admin/AdminUI'

const formatTaka = (value) => `৳${(Number(value) || 0).toLocaleString('en-US')}`

const AdminDelivery = () => {
  const {
    settings,
    saveSettingsNow,
    updateSettings,
    addDeliveryCharge,
    updateDeliveryCharge,
    deleteDeliveryCharge,
    addDeliverySlot,
    updateDeliverySlot,
    deleteDeliverySlot,
  } = useSettings()
  const [showChargeModal, setShowChargeModal] = useState(false)
  const [showSlotModal, setShowSlotModal] = useState(false)
  const [editingCharge, setEditingCharge] = useState(null)
  const [editingSlot, setEditingSlot] = useState(null)
  const [chargeForm, setChargeForm] = useState({ area: '', charge: '' })
  const [slotForm, setSlotForm] = useState({ label: '', enabled: true })
  // The old input saved on every keystroke, so clearing the box wrote 0 and
  // silently switched the free-delivery offer off. Edit a draft and save it.
  const [thresholdDraft, setThresholdDraft] = useState(String(settings.freeDeliveryThreshold ?? 0))

  useEffect(() => {
    setThresholdDraft(String(settings.freeDeliveryThreshold ?? 0))
  }, [settings.freeDeliveryThreshold])

  const deliveryCharges = Array.isArray(settings.deliveryCharges) ? settings.deliveryCharges : []
  const deliverySlots = Array.isArray(settings.deliverySlots) ? settings.deliverySlots : []
  const activeThreshold = Number(settings.freeDeliveryThreshold || 0)

  const saveThreshold = () => {
    const value = Math.max(0, Math.round(Number(thresholdDraft) || 0))
    setThresholdDraft(String(value))
    updateSettings({ freeDeliveryThreshold: value })
    toast.success(
      value > 0
        ? `ফ্রি ডেলিভারি সীমা ${formatTaka(value)} সেট হয়েছে — সেভ করতে ভুলবেন না`
        : 'ফ্রি ডেলিভারি বন্ধ (0) সেট হয়েছে — সেভ করতে ভুলবেন না'
    )
  }

  const closeChargeModal = () => {
    setShowChargeModal(false)
    setEditingCharge(null)
    setChargeForm({ area: '', charge: '' })
  }

  const closeSlotModal = () => {
    setShowSlotModal(false)
    setEditingSlot(null)
    setSlotForm({ label: '', enabled: true })
  }

  const handleChargeSubmit = (e) => {
    e.preventDefault()
    if (editingCharge) {
      updateDeliveryCharge(editingCharge.id, {
        area: chargeForm.area,
        charge: Number(chargeForm.charge),
      })
      toast.success('ডেলিভারি চার্জ আপডেট হয়েছে — সেভ করতে ভুলবেন না')
    } else {
      addDeliveryCharge({ area: chargeForm.area, charge: Number(chargeForm.charge) })
      toast.success('ডেলিভারি চার্জ যোগ হয়েছে — সেভ করতে ভুলবেন না')
    }
    closeChargeModal()
  }

  const handleSlotSubmit = (e) => {
    e.preventDefault()
    if (editingSlot) {
      updateDeliverySlot(editingSlot.id, slotForm)
      toast.success('ডেলিভারি সময়সূচি আপডেট হয়েছে — সেভ করতে ভুলবেন না')
    } else {
      addDeliverySlot(slotForm)
      toast.success('ডেলিভারি সময়সূচি যোগ হয়েছে — সেভ করতে ভুলবেন না')
    }
    closeSlotModal()
  }

  return (
    <div>
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />
      <AdminPageHeader
        icon={Truck}
        title="ডেলিভারি ও লজিস্টিকস"
        description="ফ্রি ডেলিভারির সীমা, এলাকাভিত্তিক চার্জ ও ডেলিভারির সময়সূচি ঠিক করুন"
      />

      <AdminPanel padded className="mb-5">
        <AdminSectionHeader
          title="ফ্রি ডেলিভারি"
          description="এই পরিমাণ বা তার বেশি অর্ডারে ডেলিভারি ফ্রি হবে। ০ দিলে অফারটি বন্ধ থাকবে। হোম পেজ ও কার্টে এই অফারটি স্বয়ংক্রিয়ভাবে দেখানো হবে।"
        />
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-56">
            <label className={ADMIN_LABEL_CLASS}>সর্বনিম্ন অর্ডারের পরিমাণ (৳)</label>
            <input
              type="number"
              min="0"
              value={thresholdDraft}
              onChange={(e) => setThresholdDraft(e.target.value.replace(/[^\d]/g, ''))}
              className={ADMIN_INPUT_CLASS}
            />
          </div>
          <button type="button" onClick={saveThreshold} className={ADMIN_BTN_PRIMARY}>
            <Save size={17} />
            প্রয়োগ করুন
          </button>
          <p className="w-full text-xs leading-relaxed text-gray-500">
            {activeThreshold > 0
              ? `সেভ করার পর কার্যকর হবে: ${formatTaka(activeThreshold)} বা তার বেশি অর্ডারে ফ্রি ডেলিভারি।`
              : 'সেভ করার পর বন্ধ থাকবে (0)। সাইটে ফ্রি ডেলিভারির দাবি দেখানো হবে না।'}
            <br />
            এই অঙ্কের নিচে থাকলে চেকআউটে নিচের রো অনুযায়ী ডেলিভারি চার্জ যোগ হবে।
          </p>
        </div>
      </AdminPanel>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Delivery Charges */}
        <AdminPanel className="overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-4">
            <AdminSectionHeader
              title="ডেলিভারি চার্জ"
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setEditingCharge(null)
                    setChargeForm({ area: '', charge: '' })
                    setShowChargeModal(true)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
                >
                  <Plus size={15} />
                  যোগ করুন
                </button>
              }
            />
            <p className="mt-2 text-xs leading-relaxed text-gray-500">
              &quot;Inside Dhaka&quot; ও &quot;Outside Dhaka&quot; নামের রো দুটি চেকআউটে
              ঢাকা/ঢাকার বাইরের চার্জ হিসেবে ব্যবহৃত হয়।
            </p>
          </div>
          <div className="space-y-2.5 p-4 sm:p-5">
            {deliveryCharges.map((charge) => (
              <div
                key={charge.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">{charge.area}</p>
                  <p className="mt-0.5 text-sm font-semibold text-gray-600">
                    {formatTaka(charge.charge)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCharge(charge)
                      setChargeForm({ area: charge.area, charge: charge.charge })
                      setShowChargeModal(true)
                    }}
                    className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                    title="এডিট"
                    aria-label={`${charge.area} এডিট করুন`}
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('এই ডেলিভারি চার্জটি মুছে ফেলবেন?')) {
                        deleteDeliveryCharge(charge.id)
                        toast.success('ডেলিভারি চার্জ মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
                      }
                    }}
                    className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                    title="মুছুন"
                    aria-label={`${charge.area} মুছুন`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            {deliveryCharges.length === 0 && (
              <p className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500">
                এখনো কোনো ডেলিভারি চার্জ নেই। “যোগ করুন” চেপে &quot;Inside Dhaka&quot; ও
                &quot;Outside Dhaka&quot; তৈরি করুন।
              </p>
            )}
          </div>
        </AdminPanel>

        {/* Delivery Slots */}
        <AdminPanel className="overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-4">
            <AdminSectionHeader
              title="ডেলিভারি সময়সূচি"
              description="চেকআউটে “পছন্দের ডেলিভারি সময়” দেখাতে সময়সূচি যোগ করুন।"
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setEditingSlot(null)
                    setSlotForm({ label: '', enabled: true })
                    setShowSlotModal(true)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#d63a16]"
                >
                  <Plus size={15} />
                  যোগ করুন
                </button>
              }
            />
          </div>
          <div className="space-y-2.5 p-4 sm:p-5">
            {deliverySlots.map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Clock3 size={16} className="shrink-0 text-gray-400" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-gray-900">{slot.label}</p>
                    <span
                      className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        slot.enabled !== false
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {slot.enabled !== false ? 'চালু' : 'বন্ধ'}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSlot(slot)
                      setSlotForm({ label: slot.label || '', enabled: slot.enabled !== false })
                      setShowSlotModal(true)
                    }}
                    className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                    title="এডিট"
                    aria-label={`${slot.label || 'সময়সূচি'} এডিট করুন`}
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('এই ডেলিভারি সময়সূচিটি মুছে ফেলবেন?')) {
                        deleteDeliverySlot(slot.id)
                        toast.success('ডেলিভারি সময়সূচি মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
                      }
                    }}
                    className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                    title="মুছুন"
                    aria-label={`${slot.label || 'সময়সূচি'} মুছুন`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            {deliverySlots.length === 0 && (
              <p className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500">
                এখনো কোনো সময়সূচি নেই। চেকআউটে “পছন্দের ডেলিভারি সময়” দেখাতে যোগ করুন।
              </p>
            )}
          </div>
        </AdminPanel>
      </div>

      <AdminModal
        open={showChargeModal}
        onClose={closeChargeModal}
        icon={Truck}
        title={editingCharge ? 'চার্জ এডিট' : 'চার্জ যোগ করুন'}
        subtitle="এলাকার নাম ও ডেলিভারি চার্জ লিখুন"
        maxWidth="max-w-md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeChargeModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="delivery-charge-form" className={ADMIN_BTN_PRIMARY}>
              {editingCharge ? 'আপডেট করুন' : 'সেভ করুন'}
            </button>
          </div>
        }
      >
        <form id="delivery-charge-form" onSubmit={handleChargeSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>এলাকা</label>
            <input
              type="text"
              value={chargeForm.area}
              onChange={(e) => setChargeForm({ ...chargeForm, area: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>চার্জ (৳)</label>
            <input
              type="number"
              value={chargeForm.charge}
              onChange={(e) => setChargeForm({ ...chargeForm, charge: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              required
            />
          </div>
        </form>
      </AdminModal>

      <AdminModal
        open={showSlotModal}
        onClose={closeSlotModal}
        icon={Clock3}
        title={editingSlot ? 'সময়সূচি এডিট' : 'সময়সূচি যোগ করুন'}
        subtitle="চেকআউটে দেখানো ডেলিভারির সময় লিখুন"
        maxWidth="max-w-md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeSlotModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="delivery-slot-form" className={ADMIN_BTN_PRIMARY}>
              {editingSlot ? 'আপডেট করুন' : 'সেভ করুন'}
            </button>
          </div>
        }
      >
        <form id="delivery-slot-form" onSubmit={handleSlotSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>সময়সূচির নাম</label>
            <input
              type="text"
              value={slotForm.label}
              onChange={(e) => setSlotForm({ ...slotForm, label: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              placeholder="যেমন সকাল ১০টা - ১২টা"
              required
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50/60 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={slotForm.enabled}
              onChange={(e) => setSlotForm({ ...slotForm, enabled: e.target.checked })}
              className="h-4 w-4 accent-[#EF4A23]"
            />
            <span className="text-sm font-medium text-gray-700">চালু</span>
          </label>
        </form>
      </AdminModal>
    </div>
  )
}

export default AdminDelivery
