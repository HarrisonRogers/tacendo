import { Code, CodeBlock as HighlightedCode, CodeHeader } from '../animate-ui/components/animate/code'

// A fenced code block from a reply: highlighted, with its language and a copy button.
export default function CodeBlock({ code, language }: { code: string, language?: string }) {
  return (
    <Code code={code} className="rounded-xl">
      <CodeHeader copyButton className="h-9 font-mono text-xs">
        <span className="truncate">{language ?? 'text'}</span>
      </CodeHeader>
      <HighlightedCode lang={language?.toLowerCase() ?? 'text'} />
    </Code>
  )
}
