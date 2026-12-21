import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, RotateCcw, Save } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAdminLang } from '../../admin/i18n/AdminLanguage'
import {
  commitAllStaged,
  discardStaged,
  stagedKeys,
  subscribeStage,
} from '../../services/store'

/**
 * Live list of rows that have unsaved admin edits. Edits stay in memory until
 * the owner presses a Save button, so nothing goes live by accident.
 */
export const useStagedChanges = () => {
  const [keys, setKeys] = useState(() => stagedKeys())

  useEffect(() => {
    const update = () => setKeys(stagedKeys())
    const unsubscribe = subscribeStage(update)
    update()
    return unsubscribe
  }, [])

  return keys
}

const AdminSaveBar = ({ keys, onSave, note, className = '' }) => {
  const { lang } = useAdminLang()
  const isEn = lang === 'en'
  const staged = useStagedChanges()
  const relevant = keys ? staged.filter((key) => keys.includes(key)) : staged
  const dirty = relevant.length > 0

  const handleSave = () => {
    const ok = onSave ? onSave() : commitAllStaged()
    // Pages with form validation can return 'invalid' after showing their own
    // message; never stack a misleading "storage failed" toast on top of it.
    if (ok === 'invalid') return
    if (ok !== false) {
      toast.success(isEn ? 'Changes saved' : 'পরিবর্তন সেভ হয়েছে')
    } else {
      toast.error(
        isEn
          ? 'Could not save. Check the browser storage and try again.'
          : 'সেভ করা যায়নি। ব্রাউজার স্টোরেজ দেখে আবার চেষ্টা করুন।'
      )
    }
  }

  const handleDiscard = () => {
    if (!window.confirm(
      isEn ? 'Discard the unsaved changes?' : 'সেভ না করা পরিবর্তনগুলো বাতিল করবেন?'
    )) {
      return
    }
    discardStaged(keys)
    toast.success(isEn ? 'Unsaved changes discarded' : 'সেভ না করা পরিবর্তন বাতিল হয়েছে')
  }

  return (
    <div
      className={`admin-savebar mb-5 flex flex-col gap-3 rounded-xl border px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between ${
        dirty ? 'border-amber-300 bg-amber-50' : 'border-green-200 bg-green-50'
      } ${className}`}
    >
      <div className="flex items-start gap-2">
        {dirty ? (
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
        ) : (
          <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-green-600" />
        )}
        <div>
          <p className={`text-sm font-semibold ${dirty ? 'text-amber-900' : 'text-green-800'}`}>
            {dirty
              ? isEn
                ? `${relevant.length} unsaved change${relevant.length > 1 ? 's' : ''}`
                : `${relevant.length}টি পরিবর্তন এখনো সেভ হয়নি`
              : isEn
                ? 'All changes saved'
                : 'সব পরিবর্তন সেভ করা আছে'}
          </p>
          <p className={`mt-0.5 text-xs ${dirty ? 'text-amber-800' : 'text-green-700'}`}>
            {note ||
              (isEn
                ? 'Nothing is published until you press Save.'
                : 'সেভ বাটনে চাপার আগে কোনো পরিবর্তন লাইভ হবে না।')}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handleDiscard}
          disabled={!dirty}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw size={15} />
          {isEn ? 'Discard' : 'বাতিল'}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4A23] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#d63a16] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Save size={15} />
          {isEn ? 'Save changes' : 'সেভ করুন'}
        </button>
      </div>
    </div>
  )
}

export default AdminSaveBar
