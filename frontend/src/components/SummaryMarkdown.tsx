import type { ReactNode } from 'react'

const renderInlineFormatting = (text: string): ReactNode[] => {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return <strong key={idx}>{token.slice(2, -2)}</strong>
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return <em key={idx}>{token.slice(1, -1)}</em>
    }
    return token
  })
}

export default function SummaryMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let bulletBuffer: string[] = []

  const flushBullets = (keyPrefix: number) => {
    if (bulletBuffer.length === 0) return
    const items = [...bulletBuffer]
    bulletBuffer = []
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="summary-list">
        {items.map((item, idx) => (
          <li key={idx}>{renderInlineFormatting(item)}</li>
        ))}
      </ul>
    )
  }

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim()
    if (!line) {
      flushBullets(index)
      return
    }

    if (line.startsWith('## ') || line.startsWith('### ')) {
      flushBullets(index)
      const heading = line.replace(/^#{2,3}\s+/, '')
      blocks.push(
        <h4 key={`h-${index}`} className="summary-heading">
          {heading}
        </h4>
      )
      return
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      bulletBuffer.push(line.slice(2).trim())
      return
    }

    flushBullets(index)
    blocks.push(
      <p key={`p-${index}`} className="summary-paragraph">
        {renderInlineFormatting(line)}
      </p>
    )
  })

  flushBullets(lines.length)

  return <div className="summary-content">{blocks}</div>
}
