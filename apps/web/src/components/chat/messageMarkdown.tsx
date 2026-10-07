import Markdown, { type Components } from 'react-markdown'

const MarkdownComponents: Components = {
  a: ({ href, children, title }) => (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>
  ),
  // Keep message images from automatically contacting external servers.
  img: ({ src, alt }) => (
    <a href={src} target="_blank" rel="noopener noreferrer">{alt || 'View image'}</a>
  ),
}

export default function MessageMarkdown({ text }: { text: string }) {
  return (
    <div className="message-markdown min-w-0 text-[15px] leading-7 [overflow-wrap:anywhere]">
      <Markdown components={MarkdownComponents}>{text}</Markdown>
    </div>
  )
}
