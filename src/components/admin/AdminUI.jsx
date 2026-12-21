import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

// Shared visual tokens for every admin screen. Keeping these in one place stops
// individual pages from drifting into different input sizes, button colours and
// card shadows as new features are added.
export const ADMIN_INPUT_CLASS =
  'w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 shadow-sm transition focus:border-[#EF4A23] focus:outline-none focus:ring-2 focus:ring-[#EF4A23]/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500'

export const ADMIN_LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-gray-700'

export const ADMIN_BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#EF4A23] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#d63a16] disabled:cursor-not-allowed disabled:opacity-60'

export const ADMIN_BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition hover:border-gray-400 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60'

export const ADMIN_BTN_DANGER =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-600 shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60'

export const ADMIN_ICON_BTN =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4A23]/30'

export const ADMIN_TABLE_HEAD_ROW =
  'bg-gray-50/80 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500'

export const AdminPageHeader = ({
  icon: Icon,
  title,
  description,
  actions,
  className = '',
}) => (
  <div
    className={`mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between ${className}`}
  >
    <div className="flex min-w-0 items-start gap-3">
      {Icon ? (
        <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#EF4A23] ring-1 ring-orange-100">
          <Icon size={22} />
        </span>
      ) : null}
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-gray-500">{description}</p>
        ) : null}
      </div>
    </div>
    {actions ? (
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
    ) : null}
  </div>
)

export const AdminPanel = ({ as: Tag = 'div', className = '', padded = false, children, ...rest }) => (
  <Tag
    className={`rounded-xl border border-gray-200 bg-white shadow-sm ${
      padded ? 'p-4 sm:p-5' : ''
    } ${className}`}
    {...rest}
  >
    {children}
  </Tag>
)

export const AdminSectionHeader = ({ title, description, actions, className = '' }) => (
  <div
    className={`flex flex-wrap items-start justify-between gap-3 ${className}`}
  >
    <div className="min-w-0">
      <h2 className="text-base font-semibold text-gray-900 sm:text-lg">{title}</h2>
      {description ? (
        <p className="mt-0.5 text-sm leading-relaxed text-gray-500">{description}</p>
      ) : null}
    </div>
    {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
)

const STAT_TONES = {
  brand: 'bg-orange-50 text-[#EF4A23] ring-orange-100',
  blue: 'bg-blue-50 text-blue-600 ring-blue-100',
  green: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  purple: 'bg-purple-50 text-purple-600 ring-purple-100',
  amber: 'bg-amber-50 text-amber-600 ring-amber-100',
  gray: 'bg-gray-50 text-gray-600 ring-gray-200',
}

export const AdminStatCard = ({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'brand',
  active = false,
  onClick,
  disabled = false,
  className = '',
}) => {
  const interactive = typeof onClick === 'function'
  const Tag = interactive ? 'button' : 'div'
  const toneClass = STAT_TONES[tone] || STAT_TONES.brand
  return (
    <Tag
      {...(interactive
        ? {
            type: 'button',
            onClick,
            disabled,
            'aria-pressed': active,
          }
        : {})}
      className={`group flex w-full items-center gap-3.5 rounded-xl border bg-white p-4 text-left shadow-sm transition ${
        active
          ? 'border-[#EF4A23]/40 ring-2 ring-[#EF4A23]/10'
          : 'border-gray-200'
      } ${
        interactive && !disabled
          ? 'hover:-translate-y-0.5 hover:border-gray-300 hover:shadow-md'
          : ''
      } ${disabled ? 'cursor-default opacity-60' : ''} ${className}`}
    >
      {Icon ? (
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 transition ${
            interactive ? 'group-hover:scale-105' : ''
          } ${toneClass}`}
        >
          <Icon size={19} />
        </span>
      ) : null}
      <span className="min-w-0">
        <span className="block text-xs font-medium text-gray-500">{label}</span>
        <span className="mt-0.5 block truncate text-xl font-bold leading-tight text-gray-900 sm:text-2xl">
          {value}
        </span>
        {hint ? <span className="mt-0.5 block text-[11px] text-gray-500">{hint}</span> : null}
      </span>
    </Tag>
  )
}

export const AdminEmptyState = ({ icon: Icon, title, description, action, className = '' }) => (
  <div className={`flex flex-col items-center justify-center px-6 py-12 text-center ${className}`}>
    {Icon ? (
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gray-50 text-gray-400 ring-1 ring-gray-200">
        <Icon size={22} />
      </span>
    ) : null}
    <p className="font-medium text-gray-800">{title}</p>
    {description ? (
      <p className="mt-1 max-w-md text-sm leading-relaxed text-gray-500">{description}</p>
    ) : null}
    {action ? <div className="mt-4">{action}</div> : null}
  </div>
)

/**
 * One dialog shell for create/edit forms. It closes on Escape or a backdrop
 * click, keeps the action footer outside the scrolling body, and becomes a
 * full-width bottom sheet on phones so long forms stay usable.
 */
export const AdminModal = ({
  open = true,
  onClose,
  title,
  subtitle,
  icon: Icon,
  children,
  footer,
  headerActions,
  maxWidth = 'max-w-lg',
}) => {
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-gray-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`admin-modal flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl sm:rounded-2xl ${maxWidth}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            {Icon ? (
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#EF4A23] ring-1 ring-orange-100">
                <Icon size={18} />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-gray-900">{title}</h2>
              {subtitle ? <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p> : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer ? (
          <div className="shrink-0 border-t border-gray-100 bg-gray-50/70 px-5 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  )
}

export default AdminPageHeader
