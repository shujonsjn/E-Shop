import { Fragment } from 'react'

// A very small, safe subset of Markdown used by product descriptions:
//   **bold**      -> <strong>
//   # / ## / ###  -> heading (bigger keyword text)
//   - item        -> bullet list
// Plain text keeps working exactly as before, so old descriptions render fine.
const INLINE_PATTERN = /(\*\*[^*\n]+\*\*)/g

const renderInline = (text, keyPrefix) => {
  const parts = String(text).split(INLINE_PATTERN)
  return parts.map((part, index) => {
    if (/^\*\*[^*\n]+\*\*$/.test(part)) {
      return <strong key={`${keyPrefix}-b-${index}`}>{part.slice(2, -2)}</strong>
    }
    return <Fragment key={`${keyPrefix}-t-${index}`}>{part}</Fragment>
  })
}

const parseBlocks = (value) => {
  const source = Array.isArray(value) ? value.join('\n\n') : String(value || '')
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let list = null

  lines.forEach((line) => {
    const trimmed = line.trim()
    if (!trimmed) {
      list = null
      return
    }

    const bullet = trimmed.match(/^[-*]\s+(.*)$/)
    if (bullet) {
      if (!list) {
        list = { type: 'ul', items: [] }
        blocks.push(list)
      }
      list.items.push(bullet[1])
      return
    }

    list = null
    const heading = trimmed.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      blocks.push({ type: `h${heading[1].length}`, text: heading[2] })
      return
    }

    blocks.push({ type: 'p', text: trimmed })
  })

  return blocks
}

const RichText = ({ value, className = '' }) => {
  const blocks = parseBlocks(value)
  if (!blocks.length) return null

  return (
    <div className={`rich-text ${className}`.trim()}>
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`
        if (block.type === 'ul') {
          return (
            <ul key={key}>
              {block.items.map((item, itemIndex) => (
                <li key={`${key}-${itemIndex}`}>{renderInline(item, `${key}-${itemIndex}`)}</li>
              ))}
            </ul>
          )
        }
        if (block.type === 'p') {
          return <p key={key}>{renderInline(block.text, key)}</p>
        }
        const Tag = block.type
        return <Tag key={key}>{renderInline(block.text, key)}</Tag>
      })}
    </div>
  )
}

export default RichText
