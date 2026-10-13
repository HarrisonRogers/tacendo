import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import CodeBlock from './codeBlock'

const MarkdownComponents: Components = {
  a: ({ href, children, title }) => (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
  ),
  // Keep message images from automatically contacting external servers.
  img: ({ src, alt }) => (
    <a href={src} target="_blank" rel="noopener noreferrer">{alt || 'View image'}</a>
  ),
  pre: ({ node, children }) => {
    const code = node?.children.find(child => child.type === 'element' && child.tagName === 'code')
    if (code?.type !== 'element') return <pre>{children}</pre>
    const classNames = Array.isArray(code.properties.className) ? code.properties.className.map(String) : []
    const language = classNames.find(name => name.startsWith('language-'))?.slice('language-'.length)
    const text = code.children.map(child => child.type === 'text' ? child.value : '').join('').replace(/\n$/, '')
    return <CodeBlock code={text} language={language} />
  },
  // Wide tables scroll sideways instead of stretching the reply.
  table: ({ children }) => (
    <div className="table-scroll"><table>{children}</table></div>
  ),
}

type HastNode = { type: string, tagName?: string, value?: string, children?: HastNode[] }

const BLOCK_TAGS = new Set(['p', 'ul', 'ol', 'pre', 'blockquote', 'table', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

const isBlock = (node?: HastNode) => node?.type === 'element' && BLOCK_TAGS.has(node.tagName ?? '')

// List items keep pre-wrap for the model's line breaks, so the newlines between
// an item's text and a nested list would otherwise show as blank lines.
function rehypeTrimListItems() {
  const walk = (node: HastNode) => {
    if (!node.children) return
    if (node.tagName === 'li') {
      node.children = node.children.filter((child, index, siblings) => {
        if (child.type !== 'text' || child.value?.trim()) return true
        const previous = siblings[index - 1]
        const next = siblings[index + 1]
        return !(!previous || !next || isBlock(previous) || isBlock(next))
      })
    }
    node.children.forEach(walk)
  }
  return (tree: HastNode) => walk(tree)
}

export default function MessageMarkdown({ text }: { text: string }) {
  return (
    <div className="message-markdown min-w-0 text-[15px] leading-7 [overflow-wrap:anywhere]">
      <Markdown components={MarkdownComponents} remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeTrimListItems]}>{text}</Markdown>
    </div>
  )
}
