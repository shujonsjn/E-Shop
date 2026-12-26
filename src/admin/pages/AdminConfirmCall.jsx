import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Headphones,
  Info,
  Loader2,
  PhoneCall,
  PhoneOutgoing,
  ShieldCheck,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useSettings } from '../../context/SettingsContext'
import {
  ADMIN_BTN_SECONDARY,
  ADMIN_INPUT_CLASS,
  ADMIN_LABEL_CLASS,
  AdminPanel,
} from '../../components/admin/AdminUI'
import {
  CONFIRM_CALL_MENU_BN,
  normalizeConfirmCallSettings,
  normalizePhoneE164,
} from '../../../shared/confirm-call.js'
import {
  fetchConfirmCallCapabilities,
  sendConfirmTestCall,
} from '../../services/confirmCall'
import { useAdminLang } from '../i18n/AdminLanguage'

const hourToTime = (hour) => `${String(Math.min(23, Math.max(0, Number(hour) || 0))).padStart(2, '0')}:00`

const ConfirmCallPanel = () => {
  const { settings, updateSettings } = useSettings()
  const { t } = useAdminLang()
  const cc = normalizeConfirmCallSettings(settings.confirmCall)
  const [cap, setCap] = useState(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    let alive = true
    fetchConfirmCallCapabilities().then((result) => {
      if (alive) setCap(result)
    })
    return () => {
      alive = false
    }
  }, [])

  const patch = (updates) => {
    updateSettings({ confirmCall: { ...cc, ...updates } })
  }

  const onTimeChange = (key, value) => {
    const hour = Number(String(value || '').split(':')[0])
    if (Number.isFinite(hour) && String(value || '').includes(':')) patch({ [key]: hour })
  }

  const helplineE164 = normalizePhoneE164(cc.helplineNumber)

  const handleTest = async () => {
    const to = String(cc.testNumber || '').trim()
    if (!to) {
      toast.error('টেস্ট কলের জন্য একটি নম্বর দিন')
      return
    }
    setTesting(true)
    try {
      const result = await sendConfirmTestCall(to)
      if (result.ok) {
        toast.success('টেস্ট কল পাঠানো হয়েছে — ফোন ধরুন')
        return
      }
      if (result.code === 'not_configured' || result.code === 'public_url_missing') {
        toast.error(result.message || 'আগে Twilio সেট করুন')
      } else if (result.code === 'bad_phone') {
        toast.error(result.message || 'সঠিক ফোন নম্বর দিন')
      } else {
        toast.error(result.message || 'টেস্ট কল পাঠানো যায়নি')
      }
    } finally {
      setTesting(false)
    }
  }

  const twilioReady = cap?.ok === true && cap?.twilio?.configured === true
  const helplineHint = cc.helplineNumber.trim()
    ? helplineE164
      ? `${t('কল যাবে:')} ${helplineE164}`
      : 'নম্বরটি সঠিক নয় — 01XXXXXXXXX বা +8801XXXXXXXXX লিখুন'
    : 'খালি থাকলে মেনুতে ৩ নম্বরের অপশন শোনানো হবে না।'

  const menuRows = [
    { key: '1', text: CONFIRM_CALL_MENU_BN.confirm, muted: false },
    { key: '2', text: CONFIRM_CALL_MENU_BN.cancel, muted: false },
    { key: '3', text: CONFIRM_CALL_MENU_BN.helpline, muted: !helplineE164 },
  ]

  return (
    <AdminPanel className="mb-6 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 bg-gradient-to-r from-orange-50/80 via-white to-white p-4 sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#EF4A23] shadow-sm ring-1 ring-orange-100">
            <PhoneCall size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900">অর্ডার কনফার্ম কল (Twilio IVR)</h2>
            <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-gray-500">
              নতুন অর্ডার এলে কাস্টমারকে অটোমেটিক ফোন করে অর্ডার কনফার্ম করবে: ১ = কনফার্ম, ২ =
              বাতিল, ৩ = হেল্পলাইনে কানেক্ট।
            </p>
          </div>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer select-none items-center gap-2.5">
          <input
            type="checkbox"
            checked={cc.enabled}
            onChange={(event) => patch({ enabled: event.target.checked })}
            className="peer sr-only"
          />
          <span
            className={`relative h-5 w-9 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#EF4A23]/40 peer-focus-visible:ring-offset-2 ${
              cc.enabled ? 'bg-emerald-500' : 'bg-gray-300'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                cc.enabled ? 'left-[18px]' : 'left-0.5'
              }`}
            />
          </span>
          <span
            className={`text-sm font-semibold ${
              cc.enabled ? 'text-emerald-700' : 'text-gray-600'
            }`}
          >
            {cc.enabled ? 'অটো-কল চালু' : 'অটো-কল বন্ধ'}
          </span>
        </label>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        {/* Server capability status */}
        {cap && !cap.ok && cap.code !== 'no_session' ? (
          <div className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-600">
            <Info size={15} className="mt-0.5 shrink-0" />
            <p>
              সার্ভার স্ট্যাটাস এখন পাওয়া যাচ্ছে না (লোকাল ডেভ সার্ভারে API চলে না)। Vercel-এ
              ডিপ্লয় করার পর এখানে Twilio ও ভয়েসের অবস্থা দেখা যাবে।
            </p>
          </div>
        ) : null}

        {cap?.ok ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ring-1 ${
                twilioReady
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                  : 'bg-red-50 text-red-700 ring-red-200'
              }`}
            >
              {twilioReady ? <ShieldCheck size={13} /> : <AlertTriangle size={13} />}
              {twilioReady
                ? `${t('Twilio কানেক্টেড')} (${cap.twilio.fromNumber})`
                : t('Twilio কানেক্টেড নয়')}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ring-1 ${
                cap.tts?.provider
                  ? 'bg-blue-50 text-blue-700 ring-blue-200'
                  : 'bg-amber-50 text-amber-800 ring-amber-200'
              }`}
            >
              <PhoneOutgoing size={13} />
              {cap.tts?.provider
                ? `${t('বাংলা ভয়েস:')} ${cap.tts.provider === 'google' ? 'Google TTS' : 'ElevenLabs'}`
                : t('বাংলা ভয়েস নেই — ইংরেজি ভয়েসে কল যাবে')}
            </span>
            {cap.serviceRoleConfigured === false ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-700 ring-1 ring-red-200">
                <AlertTriangle size={13} /> SUPABASE_SERVICE_ROLE_KEY নেই
              </span>
            ) : null}
          </div>
        ) : null}

        {cap?.ok && cap.twilio?.missing?.length > 0 ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-xs leading-relaxed text-blue-900">
            <p className="font-semibold">Vercel → Settings → Environment Variables-এ যোগ করুন:</p>
            <p className="mt-1 font-mono text-[11px]">{cap.twilio.missing.join('  ·  ')}</p>
            <p className="mt-1.5 text-blue-800">
              সাথে PUBLIC_BASE_URL (যেমন https://kinile.com) দিন। Twilio-র পেইড অ্যাকাউন্ট ও একটি
              Twilio নম্বর (TWILIO_FROM_NUMBER) লাগবে; বাংলা ভয়েসের জন্য GOOGLE_TTS_API_KEY বা
              ELEVENLABS_API_KEY যোগ করলে ভয়েস বাংলায় শোনাবে, নাহলে ইংরেজি ভয়েসে যাবে।
            </p>
          </div>
        ) : null}

        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
            সময়সূচি ও রিট্রাই
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block sm:col-span-2 lg:col-span-1">
              <span className={ADMIN_LABEL_CLASS}>হেল্পলাইন নম্বর (৩ চাপলে এখানে যাবে)</span>
              <input
                type="tel"
                value={cc.helplineNumber}
                onChange={(event) => patch({ helplineNumber: event.target.value })}
                placeholder="01XXXXXXXXX"
                className={ADMIN_INPUT_CLASS}
                data-no-i18n
              />
              <span className="mt-1 block text-[11px] text-gray-500">{helplineHint}</span>
            </label>

            <label className="block">
              <span className={ADMIN_LABEL_CLASS}>কল শুরুর সময় (ঢাকা)</span>
              <input
                type="time"
                step="3600"
                value={hourToTime(cc.startHour)}
                onChange={(event) => onTimeChange('startHour', event.target.value)}
                className={ADMIN_INPUT_CLASS}
              />
            </label>

            <label className="block">
              <span className={ADMIN_LABEL_CLASS}>কল শেষের সময় (ঢাকা)</span>
              <input
                type="time"
                step="3600"
                value={hourToTime(cc.endHour)}
                onChange={(event) => onTimeChange('endHour', event.target.value)}
                className={ADMIN_INPUT_CLASS}
              />
            </label>

            <label className="block">
              <span className={ADMIN_LABEL_CLASS}>সর্বোচ্চ কতবার কল (১–৫)</span>
              <input
                type="number"
                min="1"
                max="5"
                step="1"
                value={cc.maxAttempts}
                onChange={(event) => patch({ maxAttempts: Number(event.target.value) || 1 })}
                className={ADMIN_INPUT_CLASS}
              />
            </label>

            <label className="block">
              <span className={ADMIN_LABEL_CLASS}>না ধরলে কত মিনিট পর আবার কল</span>
              <input
                type="number"
                min="1"
                max="720"
                step="1"
                value={cc.retryGapMinutes}
                onChange={(event) => patch({ retryGapMinutes: Number(event.target.value) || 15 })}
                className={ADMIN_INPUT_CLASS}
              />
            </label>
          </div>
        </div>

        <div>
          <label className={ADMIN_LABEL_CLASS}>শুরুর কথা (গ্রিটিং — বাংলায় বলা হবে)</label>
          <textarea
            rows={3}
            value={cc.greeting}
            onChange={(event) => patch({ greeting: event.target.value })}
            placeholder="কিনিল থেকে বলছি। আপনার অর্ডার নম্বর {id}, মোট {total} টাকা।"
            className={ADMIN_INPUT_CLASS}
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500">
            <span>প্লেসহোল্ডার:</span>
            {[
              ['{id}', 'অর্ডার নম্বর'],
              ['{total}', 'মোট টাকা'],
              ['{name}', 'কাস্টমারের নাম'],
            ].map(([token, label]) => (
              <span
                key={token}
                className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-1"
              >
                <code className="font-mono text-[10px] text-gray-800">{token}</code>
                <span>{label}</span>
              </span>
            ))}
          </div>
          <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50/70 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              এর পরে ফিক্সড মেনু শোনানো হবে:
            </p>
            <div className="mt-3 space-y-2">
              {menuRows.map((row) => (
                <div
                  key={row.key}
                  className={`flex items-start gap-2.5 text-sm ${
                    row.muted ? 'text-gray-400 line-through' : 'text-gray-700'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      row.muted
                        ? 'bg-gray-200 text-gray-500'
                        : 'bg-white text-[#EF4A23] ring-1 ring-orange-200'
                    }`}
                  >
                    {row.key}
                  </span>
                  <span>{row.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#EF4A23] shadow-sm ring-1 ring-orange-100">
              <PhoneCall size={14} />
            </span>
            <p className="text-sm font-semibold text-gray-900">টেস্ট কল</p>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="block w-full sm:max-w-xs">
              <span className={ADMIN_LABEL_CLASS}>টেস্ট কল নম্বর</span>
              <input
                type="tel"
                value={cc.testNumber}
                onChange={(event) => patch({ testNumber: event.target.value })}
                placeholder="01XXXXXXXXX"
                className={ADMIN_INPUT_CLASS}
                data-no-i18n
              />
            </label>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className={ADMIN_BTN_SECONDARY}
            >
              {testing ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <PhoneCall size={16} />
              )}
              টেস্ট কল করুন
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-gray-500">
          সেটিংস বদলালে উপরের “সেভ করুন” বার দিয়ে সেভ করতে হবে — তারপরই নতুন নিয়মে কল যাবে ও
          টেস্ট কলে নতুন গ্রিটিং শোনাবে। টেস্ট কল কোনো অর্ডার বদলায় না। কল না ধরলে বা ব্যস্ত থাকলে
          উপরের সময়-অনুযায়ী আবার কল হবে; রাতের সময়সীমার বাইরে হলে পরদিন শুরুর সময়ে কল যাবে।
        </p>

        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-[11px] leading-relaxed text-amber-900">
          <Headphones size={15} className="mt-0.5 shrink-0" />
          <div className="space-y-1.5">
            <p>
              রিট্রাই ও বাদ পড়া অর্ডারের কলের জন্য প্রতি ১–২ মিনিটে নিচের এন্ডপয়েন্ট হিট করা দরকার
              (Vercel Hobby প্ল্যানে cron দিনে একবারই চলে)।
            </p>
            <code className="inline-block rounded bg-amber-100/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-900">
              /api/notify/order?call=cron
            </code>
            <p>
              cron-job.org দিয়ে হেডারসহ হিট করান:
            </p>
            <code className="inline-block rounded bg-amber-100/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-900">
              Authorization: Bearer &lt;CRON_SECRET&gt;
            </code>
            <p>
              নাহলে প্রথম কলটুকু অর্ডারের সাথেই যাবে, কিন্তু না ধরলে রিট্রাই হবে না।
            </p>
          </div>
        </div>
      </div>
    </AdminPanel>
  )
}

export default ConfirmCallPanel
