import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react'
import { useSettings } from '../context/SettingsContext'
import { useLanguage } from '../i18n/LanguageContext'
import { isValidBdPhone } from '../utils/phone'
import SafeImage from '../components/SafeImage'
import {
  requestPasswordResetOtp,
  verifyPasswordResetOtp,
  resetPasswordWithTicket,
} from '../services/customerAuth'

// Three steps: phone -> OTP (mailed to the email on the account) -> new password.
// The OTP is created and checked on the server; it never reaches the browser.
const ForgotPassword = () => {
  const { settings } = useSettings()
  const { t, tx } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()

  const [step, setStep] = useState('phone')
  const [phone, setPhone] = useState(() => location.state?.phone || '')
  const [code, setCode] = useState('')
  const [maskedEmail, setMaskedEmail] = useState('')
  const [ticket, setTicket] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const codeInputRef = useRef(null)

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setInterval(() => {
      setCooldown((value) => (value <= 1 ? 0 : value - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  useEffect(() => {
    if (step === 'otp') codeInputRef.current?.focus()
  }, [step])

  const errorMessage = (result) => {
    const codeName = result?.code || ''
    if (codeName === 'invalid_phone') {
      return tx('Enter a valid mobile number (01XXXXXXXXX)', 'সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)')
    }
    if (codeName === 'no_account') {
      return tx(
        'No account was found with this mobile number.',
        'এই মোবাইল নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।'
      )
    }
    if (codeName === 'no_email') {
      return tx(
        'This account has no email saved, so an OTP cannot be sent. Please contact the shop on WhatsApp or phone to add your email.',
        'এই অ্যাকাউন্টে কোনো ইমেইল সেভ করা নেই, তাই OTP পাঠানো যাচ্ছে না। ইমেইল যোগ করতে অনুগ্রহ করে দোকানের WhatsApp বা ফোনে যোগাযোগ করুন।'
      )
    }
    if (codeName === 'cooldown' || codeName === 'rate_limited') {
      const wait = Number(result?.retryAfter) || 45
      return tx(`Please wait ${wait} seconds and try again.`, `আর ${wait} সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।`)
    }
    if (codeName === 'invalid_code') {
      return tx('The OTP is incorrect. Please check and try again.', 'OTP সঠিক নয়। আবার দেখে লিখুন।')
    }
    if (codeName === 'expired') {
      return tx('The OTP has expired. Please request a new one.', 'OTP-এর সময় শেষ হয়ে গেছে। আবার OTP পাঠান।')
    }
    if (codeName === 'too_many_attempts') {
      return tx(
        'Too many wrong attempts. Please request a new OTP.',
        'অনেকবার ভুল OTP দেওয়া হয়েছে। অনুগ্রহ করে নতুন OTP পাঠান।'
      )
    }
    if (codeName === 'no_code') {
      return tx('No active OTP. Please request a new code.', 'কোনো সক্রিয় OTP নেই। আবার OTP পাঠান।')
    }
    if (codeName === 'weak_password') {
      return tx('Password must be at least 6 characters', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে')
    }
    if (codeName === 'password_too_long') {
      return tx('Password must be at most 72 characters', 'পাসওয়ার্ড ৭২ অক্ষরের বেশি হতে পারবে না')
    }
    if (codeName === 'invalid_ticket') {
      return tx(
        'The reset session has expired. Please request a new OTP.',
        'রিসেট সেশন শেষ হয়ে গেছে। আবার OTP পাঠান।'
      )
    }
    if (
      codeName === 'email_not_configured' ||
      codeName === 'service_role_missing' ||
      codeName === 'rpc_missing'
    ) {
      return tx(
        'The email service is not ready yet. Please contact the shop on WhatsApp or phone.',
        'ইমেইল পাঠানোর সার্ভিস এখনো চালু হয়নি। অনুগ্রহ করে দোকানের WhatsApp বা ফোনে যোগাযোগ করুন।'
      )
    }
    if (codeName === 'email_failed') {
      return tx(
        'The OTP email could not be sent. Please try again shortly.',
        'OTP ইমেইল পাঠানো যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।'
      )
    }
    if (codeName === 'network_error') {
      return tx(
        'Network problem. Please check your connection and try again.',
        'নেটওয়ার্ক সমস্যা হয়েছে। ইন্টারনেট চেক করে আবার চেষ্টা করুন।'
      )
    }
    return tx('Something went wrong. Please try again.', 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।')
  }

  const handleSendOtp = async (e) => {
    e?.preventDefault?.()
    if (busy || cooldown > 0) return
    setError('')
    if (!isValidBdPhone(phone)) {
      setError(errorMessage({ code: 'invalid_phone' }))
      return
    }
    setBusy(true)
    const result = await requestPasswordResetOtp(phone.trim())
    setBusy(false)
    if (!result.ok) {
      if (result.retryAfter) setCooldown(Number(result.retryAfter) || 0)
      setError(errorMessage(result))
      return
    }
    setMaskedEmail(result.email || '')
    setCooldown(Number(result.cooldown) || 45)
    setCode('')
    setStep('otp')
  }

  const handleVerifyOtp = async (e) => {
    e?.preventDefault?.()
    if (busy) return
    setError('')
    const cleanCode = String(code || '').replace(/\s+/g, '')
    if (!/^\d{6}$/.test(cleanCode)) {
      setError(errorMessage({ code: 'invalid_code' }))
      return
    }
    setBusy(true)
    const result = await verifyPasswordResetOtp(phone.trim(), cleanCode)
    setBusy(false)
    if (!result.ok) {
      if (result.code === 'too_many_attempts' || result.code === 'expired' || result.code === 'no_code') {
        setCooldown(0)
      }
      setError(errorMessage(result))
      return
    }
    setTicket(result.ticket || '')
    setPassword('')
    setConfirmPassword('')
    setStep('password')
  }

  const handleResetPassword = async (e) => {
    e?.preventDefault?.()
    if (busy) return
    setError('')
    if (password.length < 6) {
      setError(errorMessage({ code: 'weak_password' }))
      return
    }
    if (password.length > 72) {
      setError(errorMessage({ code: 'password_too_long' }))
      return
    }
    if (password !== confirmPassword) {
      setError(t('auth.passwordMismatch'))
      return
    }
    setBusy(true)
    const result = await resetPasswordWithTicket(ticket, password)
    setBusy(false)
    if (!result.ok) {
      setError(errorMessage(result))
      return
    }
    setStep('done')
  }

  const goToLogin = () => {
    navigate('/login', { replace: true, state: { phone: phone.trim(), resetDone: true } })
  }

  const handleResend = async () => {
    if (busy || cooldown > 0) return
    setError('')
    setBusy(true)
    const result = await requestPasswordResetOtp(phone.trim())
    setBusy(false)
    if (!result.ok) {
      if (result.retryAfter) setCooldown(Number(result.retryAfter) || 0)
      setError(errorMessage(result))
      return
    }
    setMaskedEmail(result.email || maskedEmail)
    setCooldown(Number(result.cooldown) || 45)
    setCode('')
    codeInputRef.current?.focus()
  }

  const stepTitle =
    step === 'phone' || step === 'otp'
      ? t('auth.forgotTitle')
      : step === 'password'
        ? t('auth.newPassword')
        : t('auth.resetSuccessTitle')

  const stepSubtitle =
    step === 'phone'
      ? t('auth.forgotSubtitle')
      : step === 'otp'
        ? tx('Enter the 6-digit code from your email.', 'ইমেইলে আসা ৬ ডিজিটের কোডটি লিখুন।')
        : step === 'password'
          ? tx(
              'Choose a new password for your account. Your account and orders stay the same.',
              'আপনার অ্যাকাউন্টের জন্য একটি নতুন পাসওয়ার্ড দিন। অ্যাকাউন্ট ও অর্ডার একই থাকবে।'
            )
          : t('auth.resetSuccessSubtitle')

  return (
    <div className="bg-cream/60">
      <div className="container-gb flex min-h-[70vh] items-center justify-center py-8 sm:py-12">
        <div className="w-full max-w-md">
          <div className="card overflow-hidden">
            <div className="border-b border-gray-100 bg-gradient-to-r from-brand-light to-white px-6 py-6 text-center">
              <Link to="/" className="inline-block">
                {settings.siteLogo ? (
                  <SafeImage src={settings.siteLogo} alt={settings.siteName} loading="eager" className="mx-auto h-10 w-auto object-contain" />
                ) : (
                  <span className="text-xl font-extrabold text-brand">{settings.siteName}</span>
                )}
              </Link>
              <h1 className="mt-3 text-lg font-bold text-ink sm:text-xl">{stepTitle}</h1>
              <p className="mt-1 text-xs text-ink-muted sm:text-sm">{stepSubtitle}</p>
            </div>

            <div className="space-y-3.5 p-5 sm:p-6">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium leading-5 text-red-700"
                >
                  {error}
                </div>
              )}

              {step === 'phone' && (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <div>
                    <label htmlFor="reset-phone" className="label">
                      {t('auth.phone')}
                    </label>
                    <div className="relative">
                      <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        id="reset-phone"
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value)
                          setError('')
                        }}
                        required
                        autoComplete="tel"
                        className="input pl-9"
                        placeholder="01XXXXXXXXX"
                      />
                    </div>
                    <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">
                      {tx(
                        'We will email the OTP to the email saved on your account.',
                        'আপনার অ্যাকাউন্টে সেভ করা ইমেইলে OTP পাঠানো হবে।'
                      )}
                    </p>
                  </div>
                  <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 disabled:opacity-60">
                    {busy ? t('auth.sendingOtp') : t('auth.sendOtp')}
                  </button>
                </form>
              )}

              {step === 'otp' && (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div className="flex items-start gap-2 rounded-lg border border-orange-100 bg-cream px-3 py-2 text-xs leading-5 text-ink">
                    <Mail size={15} className="mt-0.5 shrink-0 text-brand" />
                    <span>
                      {t('auth.otpSentTo')}{' '}
                      <b className="break-all">{maskedEmail || tx('your email', 'আপনার ইমেইল')}</b>
                    </span>
                  </div>
                  <div>
                    <label htmlFor="reset-otp" className="label">
                      {t('auth.otp')}
                    </label>
                    <div className="relative">
                      <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        id="reset-otp"
                        ref={codeInputRef}
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          setError('')
                        }}
                        required
                        className="input pl-9 text-center text-lg font-bold tracking-[0.45em]"
                        placeholder="••••••"
                      />
                    </div>
                    <p className="mt-1.5 text-[10.5px] leading-4 text-ink-muted">{t('auth.forgotNote')}</p>
                  </div>
                  <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 disabled:opacity-60">
                    {busy ? t('auth.verifying') : t('auth.verifyOtp')}
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setStep('phone')
                        setError('')
                        setCode('')
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-ink-muted hover:text-brand"
                    >
                      <ArrowLeft size={13} />
                      {tx('Change number', 'নম্বর বদলান')}
                    </button>
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={busy || cooldown > 0}
                      className="font-semibold text-brand hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
                    >
                      {cooldown > 0
                        ? tx(`Resend OTP in ${cooldown}s`, `${cooldown} সেকেন্ড পরে আবার পাঠান`)
                        : t('auth.resendOtp')}
                    </button>
                  </div>
                </form>
              )}

              {step === 'password' && (
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="reset-password" className="label mb-0">
                        {t('auth.newPassword')}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((show) => !show)}
                        className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-brand"
                      >
                        {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                        {showPassword ? tx('Hide', 'লুকান') : tx('Show', 'দেখুন')}
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        id="reset-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value)
                          setError('')
                        }}
                        required
                        minLength={6}
                        maxLength={72}
                        autoComplete="new-password"
                        className="input pl-9"
                        placeholder="••••••••"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reset-confirm" className="label">
                      {t('auth.confirmNewPassword')}
                    </label>
                    <div className="relative">
                      <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        id="reset-confirm"
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value)
                          setError('')
                        }}
                        required
                        autoComplete="new-password"
                        className="input pl-9"
                        placeholder="••••••••"
                      />
                    </div>
                  </div>
                  <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 disabled:opacity-60">
                    {busy ? t('auth.saving') : t('auth.updatePassword')}
                  </button>
                </form>
              )}

              {step === 'done' && (
                <div className="space-y-4 text-center">
                  <CheckCircle2 size={44} className="mx-auto text-green-600" />
                  <p className="text-sm leading-6 text-ink">
                    {tx(
                      'Your password has been updated. Sign in with your new password — your account and orders stay the same.',
                      'আপনার পাসওয়ার্ড আপডেট হয়েছে। নতুন পাসওয়ার্ড দিয়ে সাইন ইন করুন — আপনার অ্যাকাউন্ট ও অর্ডার একই থাকবে।'
                    )}
                  </p>
                  <button type="button" onClick={goToLogin} className="btn-primary w-full py-2.5">
                    {t('auth.goToLogin')}
                  </button>
                </div>
              )}

              {step !== 'done' && (
                <p className="text-center text-xs text-ink-muted">
                  <Link
                    to="/login"
                    state={phone.trim() ? { phone: phone.trim() } : undefined}
                    className="inline-flex items-center gap-1 font-semibold text-ink-muted hover:text-brand"
                  >
                    <ArrowLeft size={13} />
                    {t('auth.backToLogin')}
                  </Link>
                </p>
              )}
            </div>
          </div>

          <p className="mt-4 flex items-start justify-center gap-1.5 text-center text-[10.5px] leading-4 text-ink-muted">
            <ShieldCheck size={13} className="mt-0.5 shrink-0 text-brand" />
            {tx(
              'For your safety, the OTP is sent only to the email saved on the account.',
              'নিরাপত্তার জন্য OTP শুধু অ্যাকাউন্টে সেভ করা ইমেইলেই পাঠানো হয়।'
            )}
          </p>
        </div>
      </div>
    </div>
  )
}

export default ForgotPassword
