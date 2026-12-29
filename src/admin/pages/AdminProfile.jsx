import { useEffect, useState } from 'react'
import { KeyRound, Mail, Save, ShieldCheck, UserRound } from 'lucide-react'
import toast from 'react-hot-toast'
import ImageUpload from '../../components/admin/ImageUpload'
import {
  ADMIN_BTN_PRIMARY,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  AdminPageHeader,
  AdminPanel,
  AdminSectionHeader,
} from '../../components/admin/AdminUI'
import { useAuth } from '../../context/AuthContext'

const AdminProfile = () => {
  const { user, updateAdminProfile, changeAdminPassword } = useAuth()
  const [name, setName] = useState(user?.name || '')
  const [photo, setPhoto] = useState(
    user?.avatar || user?.photo || user?.photoURL || user?.picture || user?.avatar_url || ''
  )
  const [savingProfile, setSavingProfile] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  useEffect(() => {
    setName(user?.name || '')
    setPhoto(
      user?.avatar || user?.photo || user?.photoURL || user?.picture || user?.avatar_url || ''
    )
  }, [user?.name, user?.avatar, user?.photo, user?.photoURL, user?.picture, user?.avatar_url])

  const handleProfileSubmit = async (e) => {
    e.preventDefault()
    if (savingProfile) return
    if (!name.trim()) {
      toast.error('আপনার নাম দিন')
      return
    }
    setSavingProfile(true)
    await updateAdminProfile({ name: name.trim(), photo })
    setSavingProfile(false)
  }

  const handlePasswordSubmit = async (e) => {
    e.preventDefault()
    if (savingPassword) return
    if (!currentPassword) {
      toast.error('বর্তমান পাসওয়ার্ড দিন')
      return
    }
    if (newPassword.length < 6) {
      toast.error('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে')
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error('নতুন পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মিলছে না')
      return
    }
    setSavingPassword(true)
    const ok = await changeAdminPassword({ currentPassword, newPassword })
    setSavingPassword(false)
    if (ok) {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    }
  }

  return (
    <div className="pb-10">
      <AdminPageHeader
        icon={UserRound}
        title="অ্যাডমিন প্রোফাইল"
        description="অ্যাডমিন অ্যাকাউন্টের নাম, ছবি ও পাসওয়ার্ড পরিবর্তন করুন"
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <AdminPanel padded>
          <AdminSectionHeader
            title="অ্যাডমিনের তথ্য"
            description="এই তথ্য অ্যাডমিন প্যানেলের সাইডবার ও হেডারে দেখানো হয়"
          />
          <form onSubmit={handleProfileSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="admin-name" className={ADMIN_LABEL_CLASS}>
                নাম
              </label>
              <input
                id="admin-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={ADMIN_INPUT_CLASS}
                placeholder="আপনার নাম"
                autoComplete="name"
                required
              />
              <p className="mt-1.5 text-xs text-gray-500">
                সাইডবার ও হেডারে এই নামটাই দেখাবে
              </p>
            </div>

            <div>
              <label htmlFor="admin-email" className={ADMIN_LABEL_CLASS}>
                লগইন ইমেইল
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  id="admin-email"
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className={`${ADMIN_INPUT_CLASS} pl-9`}
                />
              </div>
              <p className="mt-1.5 text-xs text-gray-500">
                ইমেইল বদলাতে Supabase Dashboard → Authentication → Users ব্যবহার করুন।
              </p>
            </div>

            <ImageUpload
              label="প্রোফাইল ছবি"
              value={photo}
              onChange={setPhoto}
              width={512}
              height={512}
              fit="cover"
            />

            <button type="submit" disabled={savingProfile} className={ADMIN_BTN_PRIMARY}>
              <Save size={17} />
              {savingProfile ? 'সেভ হচ্ছে…' : 'প্রোফাইল সেভ করুন'}
            </button>
          </form>
        </AdminPanel>

        <div className="space-y-5">
          <AdminPanel padded>
            <AdminSectionHeader
              title="পাসওয়ার্ড বদলান"
              description="নিরাপত্তার জন্য পাসওয়ার্ড বদলাতে বর্তমান পাসওয়ার্ড দিতে হবে"
            />
            <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="admin-current-password" className={ADMIN_LABEL_CLASS}>
                  বর্তমান পাসওয়ার্ড
                </label>
                <input
                  id="admin-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={ADMIN_INPUT_CLASS}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>
              <div>
                <label htmlFor="admin-new-password" className={ADMIN_LABEL_CLASS}>
                  নতুন পাসওয়ার্ড
                </label>
                <input
                  id="admin-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={ADMIN_INPUT_CLASS}
                  placeholder="কমপক্ষে ৬ অক্ষর"
                  autoComplete="new-password"
                  required
                />
              </div>
              <div>
                <label htmlFor="admin-confirm-password" className={ADMIN_LABEL_CLASS}>
                  নতুন পাসওয়ার্ড আবার লিখুন
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={ADMIN_INPUT_CLASS}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  required
                />
              </div>
              <button type="submit" disabled={savingPassword} className={ADMIN_BTN_PRIMARY}>
                <KeyRound size={17} />
                {savingPassword ? 'আপডেট হচ্ছে…' : 'পাসওয়ার্ড বদলান'}
              </button>
            </form>
          </AdminPanel>

          <AdminPanel padded>
            <AdminSectionHeader
              title="নতুন অ্যাডমিন যোগ করা"
              description="নতুন অ্যাডমিন লগইন তৈরি করতে Supabase Dashboard → Authentication → Users থেকে ইউজার বানিয়ে App Metadata-তে role: admin রাখুন।"
            />
            <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-900">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-blue-600" />
              <p>
                অ্যাডমিন লগইন ইমেইল ও পাসওয়ার্ড দিয়ে হয়। এখান থেকে বদলানো নাম, ছবি ও
                পাসওয়ার্ড সাথে সাথে সার্ভারে সেভ হয় এবং পরের লগইনেও থাকে।
              </p>
            </div>
          </AdminPanel>
        </div>
      </div>
    </div>
  )
}

export default AdminProfile
