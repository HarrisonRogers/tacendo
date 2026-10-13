import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { absoluteUrl } from './seo'

type Props = { children?: ReactNode; href?: string; to?: string; hash?: string }

// A component whose markup has no Markdown equivalent, like a diagram, sets
// this to describe what it shows instead.
export type MarkdownComponent = { markdown?: () => string }

const block = (text: string) => `\n\n${text.trim()}\n\n`
const link = (text: string, href: string) => `[${text.trim()}](${absoluteUrl(href)})`

// Converts page content written as JSX into Markdown, for the copies of each
// page served to AI crawlers (see src/lib/llms.ts). It calls function components
// directly rather than rendering them, so they must not use hooks.
export function toMarkdown(node: ReactNode) {
  return render(node).replace(/\n{3,}/g, '\n\n').trim()
}

function render(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(render).join('')
  if (!isValidElement<Props>(node)) return ''

  const { type, props } = node
  const children = () => render(props.children)

  if (type === Fragment) return children()
  if (type === Link) return link(children(), `${props.to ?? '/'}${props.hash ? `#${props.hash}` : ''}`)
  if (typeof type === 'function') {
    const component = type as MarkdownComponent & ((props: Props) => ReactNode)
    return component.markdown ? block(component.markdown()) : render(component(props))
  }

  switch (type) {
    case 'p':
    case 'figure':
    case 'figcaption':
      return block(children())
    case 'h2':
    case 'h3':
    case 'h4':
      return block(`${'#'.repeat(Number(type[1]))} ${children().trim()}`)
    case 'aside':
      return block(children().trim().split('\n').map(line => `> ${line}`.trimEnd()).join('\n'))
    case 'ul':
    case 'dl':
      return block(children())
    case 'ol':
      return block(Children.toArray(props.children)
        .map((item, index) => `${index + 1}. ${render(isValidElement<Props>(item) ? item.props.children : item).trim()}`)
        .join('\n'))
    case 'li':
      return `- ${children().trim()}\n`
    case 'dt':
      return `- **${children().trim()}**: `
    case 'dd':
      return `${children().trim()}\n`
    case 'strong':
    case 'b':
      return `**${children()}**`
    case 'em':
    case 'i':
      return `*${children()}*`
    case 'code':
      return `\`${children()}\``
    case 'a':
      return props.href ? link(children(), props.href) : children()
    case 'br':
      return '\n'
    default:
      return children()
  }
}
