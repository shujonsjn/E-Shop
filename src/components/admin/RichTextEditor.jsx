import { useRef, useState } from 'react'
import { Bold, Eye, Heading2, List, PenLine, Type } from 'lucide-react'
import RichText from '../RichText'

// Keep in sync with COLOR_CLASSES in components/RichText.jsx.
const COLORS = [
  { key: 'red', label: 'লাল', swatch: 'bg-red-600' },
  { key: 'orange', label: 'কমলা', swatch: 'bg-orange-600' },
  { key: 'amber', label: 'সোনালি', swatch: 'bg-amber-500' },
  { key: 'green', label: 'সবুজ', swatch: 'bg-green-600' },
  { key: 'blue', label: 'নীল', swatch: 'bg-blue-600' },
  { key: 'purple', label: 'বেগুনি', swatch: 'bg-purple-600' },
  { key: 'gray', label: 'ধূসর', swatch: 'bg-gray-500' },
  { key: 'ink', label: 'কালো', swatch: 'bg-gray-900' },
]

const TOOL_CLASS =
  'inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50'

/**
 * Textarea with a tiny formatting toolbar for product descriptions.
 * The stored value stays plain text with safe tokens, so it is easy to edit
 * later and cannot inject HTML: **bold**, {big}big{/big}, {red}red{/red},
 * ## heading, - bullet.
 */
const RichTextEditor = ({
  label,
  value,
  onChange,
  placeholder,
  hint,
  rows = 5,
  className = '',
}) => {
  const areaRef = useRef(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const [preview, setPreview] = useState(false)

  const replaceRange = (start, end, text, selectStart, selectEnd) => {
    const current = valueRef.current || ''
    const next = current.slice(0, start) + text + current.slice(end)
    onChange(next)
    setTimeout(() => {
      const el = areaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(selectStart, selectEnd)
    }, 0)
  }

  const wrapSelection = (before, after, fallback) => {
    const el = areaRef.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const current = valueRef.current || ''
    const selected = current.slice(start, end)
    const inner = selected || fallback
    const text = before + inner + after
    replaceRange(start, end, text, start + before.length, start + before.length + inner.length)
  }

  const prefixCurrentLine = (prefix) => {
    const el = areaRef.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const current = valueRef.current || ''
    const lineStart = current.lastIndexOf('\n', start - 1) + 1
    if (current.slice(lineStart, lineStart + prefix.length) === prefix) return
    replaceRange(lineStart, lineStart, prefix, start + prefix.length, end + prefix.length)
  }

  return (
    <div className={className}>
      {label && <label className="mb-2 block text-sm font-medium text-gray-700">{label}</label>}

      <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 p-1.5">
        <button
          type="button"
          onClick={() => wrapSelection('**', '**', 'গুরুত্বপূর্ণ লেখা')}
          className={TOOL_CLASS}
          title="নির্বাচিত লেখা মোটা করুন"
        >
          <Bold size={14} /> মোটা
        </button>
        <button
          type="button"
          onClick={() => wrapSelection('{big}', '{/big}', 'বড় কীওয়ার্ড')}
          className={TOOL_CLASS}
          title="নির্বাচিত লেখা একটু বড় করুন"
        >
          <Type size={14} /> বড় লেখা
        </button>
        <button
          type="button"
          onClick={() => prefixCurrentLine('## ')}
          className={TOOL_CLASS}
          title="এই লাইনটি বড় শিরোনাম করুন"
        >
          <Heading2 size={14} /> বড় শিরোনাম
        </button>
        <button
          type="button"
          onClick={() => prefixCurrentLine('- ')}
          className={TOOL_CLASS}
          title="এই লাইনটি তালিকার আইটেম করুন"
        >
          <List size={14} /> তালিকা
        </button>

        <span className="mx-1 h-5 w-px bg-gray-300" aria-hidden="true" />

        <span className="flex items-center gap-1 text-xs font-semibold text-gray-600">
          রঙ:
          {COLORS.map((color) => (
            <button
              key={color.key}
              type="button"
              onClick={() => wrapSelection(`{${color.key}}`, `{/${color.key}}`, 'রঙিন লেখা')}
              className={`h-5 w-5 rounded-full ring-1 ring-black/10 transition hover:scale-110 ${color.swatch}`}
              title={`নির্বাচিত লেখা ${color.label} করুন`}
              aria-label={`${color.label} রঙ`}
            />
          ))}
        </span>

        <button
          type="button"
          onClick={() => setPreview((prev) => !prev)}
          className={`ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold ${
            preview
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          {preview ? <PenLine size={14} /> : <Eye size={14} />}
          {preview ? 'লিখুন' : 'প্রিভিউ'}
        </button>
      </div>

      {preview ? (
        <div className="min-h-[7.5rem] rounded-lg border border-gray-200 bg-white p-3">
          {value ? (
            <div data-no-i18n>
              <RichText value={value} />
            </div>
          ) : (
            <p className="text-sm text-gray-400">প্রিভিউ দেখতে প্রথমে কিছু লিখুন…</p>
          )}
        </div>
      ) : (
        <textarea
          ref={areaRef}
          value={value || ''}
          onChange={(event) => onChange(event.target.value)}
          rows={rows}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#EF4A23] focus:outline-none focus:ring-1 focus:ring-[#EF4A23]/30"
          placeholder={placeholder}
        />
      )}

      <p className="mt-1 text-xs text-gray-500">
        {hint ||
          'লেখা সিলেক্ট করে টুলবারের বাটনে চাপুন — মোটা, বড় লেখা, রঙ বা শিরোনাম হবে। হাতে লিখতে চাইলে: **মোটা**, {big}বড়{/big}, {red}লাল{/red}, ## শিরোনাম, - তালিকা।'}
      </p>
    </div>
  )
}

export default RichTextEditor
