import { useState } from 'react'
import { useSettings } from '../../context/SettingsContext'
import { Plus, Edit2, Trash2, Info, UserCog } from 'lucide-react'
import toast from 'react-hot-toast'
import AdminSaveBar from '../../components/admin/AdminSaveBar'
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

const emptyForm = { name: '', email: '', phone: '', role: 'manager' }

const AdminStaff = () => {
  const { settings, saveSettingsNow, addStaff, updateStaff, deleteStaff } = useSettings()
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)

  // `value` is stored as-is; only the label is Bengali.
  const roles = [
    { value: 'manager', label: 'ম্যানেজার' },
    { value: 'delivery_coordinator', label: 'ডেলিভারি কোঅর্ডিনেটর' },
    { value: 'data_entry', label: 'ডেটা এন্ট্রি অপারেটর' },
  ]

  const staffList = Array.isArray(settings.staff) ? settings.staff : []

  const roleLabel = (value) =>
    roles.find((r) => r.value === value)?.label || String(value || '—').replace(/_/g, ' ')

  const closeModal = () => {
    setShowModal(false)
    setEditing(null)
    setForm(emptyForm)
  }

  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm)
    setShowModal(true)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      role: form.role || 'manager',
    }
    if (!payload.name || !payload.email) {
      toast.error('নাম ও ইমেইল দুটোই দিতে হবে')
      return
    }
    if (editing) {
      updateStaff(editing.id, payload)
      toast.success('স্টাফের তথ্য আপডেট হয়েছে — সেভ করতে ভুলবেন না')
    } else {
      addStaff(payload)
      toast.success('স্টাফ যোগ করা হয়েছে — সেভ করতে ভুলবেন না')
    }
    closeModal()
  }

  const handleEdit = (staff) => {
    setEditing(staff)
    setForm({
      name: staff.name || '',
      email: staff.email || '',
      phone: staff.phone || '',
      role: staff.role || 'manager',
    })
    setShowModal(true)
  }

  return (
    <div>
      <AdminSaveBar onSave={saveSettingsNow} keys={['settings']} />
      <AdminPageHeader
        icon={UserCog}
        title="স্টাফ ব্যবস্থাপনা"
        description="স্টাফদের যোগাযোগের তথ্য ও পদ এক জায়গা থেকে ঠিক করুন"
        actions={
          <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
            <Plus size={18} />
            স্টাফ যোগ করুন
          </button>
        }
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-sm leading-relaxed text-blue-900">
        <Info size={17} className="mt-0.5 shrink-0 text-blue-600" />
        <p>
          এই পেজে শুধু স্টাফদের যোগাযোগের তথ্য রাখা হয়। এখানে কাউকে যোগ করলে অ্যাডমিন
          লগইন তৈরি হয় না — নতুন অ্যাডমিন লগইন Supabase Auth থেকে তৈরি করতে হবে।
        </p>
      </div>

      <AdminPanel className="overflow-hidden">
        {staffList.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW}>
                  <th className="px-5 py-3">নাম</th>
                  <th className="px-5 py-3">ইমেইল</th>
                  <th className="px-5 py-3">ফোন</th>
                  <th className="px-5 py-3">পদ</th>
                  <th className="px-5 py-3 text-right">কাজ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {staffList.map((staff) => (
                  <tr key={staff.id} className="transition hover:bg-orange-50/30">
                    <td className="px-5 py-3.5 font-medium text-gray-900" data-no-i18n>
                      {staff.name || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-gray-500" data-no-i18n>
                      {staff.email || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-500" data-no-i18n>
                      {staff.phone || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                        {roleLabel(staff.role)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(staff)}
                          className={`${ADMIN_ICON_BTN} hover:bg-blue-50 hover:text-blue-700`}
                          title="এডিট"
                          aria-label={`${staff.name || 'স্টাফ'} এডিট করুন`}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm('এই স্টাফ রেকর্ডটি মুছে ফেলবেন?')) {
                              deleteStaff(staff.id)
                              toast.success('স্টাফ মুছে ফেলা হয়েছে — সেভ করতে ভুলবেন না')
                            }
                          }}
                          className={`${ADMIN_ICON_BTN} hover:bg-red-50 hover:text-red-600`}
                          title="মুছুন"
                          aria-label={`${staff.name || 'স্টাফ'} মুছুন`}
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
            icon={UserCog}
            title="এখনো কোনো স্টাফ যোগ করা হয়নি"
            description="“স্টাফ যোগ করুন” চেপে কর্মীর তথ্য যোগ করুন।"
            action={
              <button type="button" onClick={openAdd} className={ADMIN_BTN_PRIMARY}>
                <Plus size={17} />
                স্টাফ যোগ করুন
              </button>
            }
          />
        )}
      </AdminPanel>

      <AdminModal
        open={showModal}
        onClose={closeModal}
        icon={UserCog}
        title={editing ? 'স্টাফ এডিট' : 'স্টাফ যোগ করুন'}
        subtitle="যোগাযোগের তথ্য ও পদ লিখুন"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={closeModal} className={ADMIN_BTN_SECONDARY}>
              বাতিল
            </button>
            <button type="submit" form="staff-form" className={ADMIN_BTN_PRIMARY}>
              {editing ? 'আপডেট করুন' : 'সেভ করুন'}
            </button>
          </div>
        }
      >
        <form id="staff-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL_CLASS}>নাম</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>ইমেইল</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={ADMIN_INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>ফোন</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className={ADMIN_INPUT_CLASS}
            />
          </div>
          <div>
            <label className={ADMIN_LABEL_CLASS}>পদ</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className={ADMIN_INPUT_CLASS}
            >
              {roles.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs leading-relaxed text-gray-500">
              এটি শুধু একটি লেবেল — এই পদ নিজে থেকে প্যানেলে কোনো অ্যাক্সেস দেয় না।
            </p>
          </div>
        </form>
      </AdminModal>
    </div>
  )
}

export default AdminStaff
