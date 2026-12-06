import { Fragment } from 'react'

// A very small, safe formatting language used by product descriptions:
//   **bold**          -> <strong>
//   {red}text{/red}   -> coloured text (red, orange, amber, green, blue, purple, gray, ink)
//   {big}text{/big}   -> slightly larger inline keyword text
//   # / ## / ###      -> heading line
//   - item            -> bullet list
// Plain text keeps working exactly as before, so old descriptions render fine.
const COLOR_CLASSES = {
  red: 'text-red-600',
  orange: 'text-orange-600',
  amber: 'text-amber-600',
  green: 'text-green-600',
  blue: 'text-blue-600',
  purple: 'text-purple-600',
  gray: 'text-gray-600',
  ink: 'text-ink',
}

const INLINE_OPEN = /\*\*|\{(big|red|orange|amber|green|blue|purple|gray|ink)\}/

const renderInline = (text, keyPrefix) => {
  const nodes = []
  let cursor = 0
  let index = 0

  while (cursor < text.length) {
    const match = text.slice(cursor).match(INLINE_OPEN)
    if (!match) {
      nodes.push(text.slice(cursor))
      break
    }

    const start = cursor + match.index
    if (start > cursor) nodes.push(text.slice(cursor, start))

    if (match[0] === '**') {
      const end = text.indexOf('**', start + 2)
      if (end === -1) {
        nodes.push(text.slice(start))
        break
      }
      const inner = text.slice(start + 2, end)
      nodes.push(
        <strong key={`${keyPrefix}-b-${index}`}>{renderInline(inner, `${keyPrefix}-b-${index}`)}</strong>
      )
      cursor = end + 2
    } else {
      const name = match[1]
      const close = `{/${name}}`
      const end = text.indexOf(close, start + match[0].length)
      if (end === -1) {
        nodes.push(text.slice(start))
        break
      }
      const inner = text.slice(start + match[0].length, end)
      const innerNodes = renderInline(inner, `${keyPrefix}-${name}-${index}`)
      nodes.push(
        name === 'big' ? (
          <span key={`${keyPrefix}-big-${index}`} className="rt-big">
            {innerNodes}
          </span>
        ) : (
          <span key={`${keyPrefix}-${name}-${index}`} className={COLOR_CLASSES[name]}>
            {innerNodes}
          </span>
        )
      )
      cursor = end + close.length
    }
    index += 1
  }

  return nodes.map((node, nodeIndex) =>
    typeof node === 'string' ? <Fragment key={`${keyPrefix}-t-${nodeIndex}`}>{node}</Fragment> : node
  )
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
