import { Link } from '@tanstack/react-router'

const links = [
  { to: '/terms', label: 'Terms & conditions' },
  { to: '/privacy', label: 'Privacy policy' },
] as const

type LegalLinksProps = {
  // Includes the alignment, centered by default.
  className?: string
  // Opens each page in a new tab, e.g. from the chat workspace, where leaving
  // the page would stop any replies in progress.
  newTab?: boolean
}

export default function LegalLinks({ className = 'justify-center', newTab = false }: LegalLinksProps) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap items-center gap-x-5 gap-y-1 ${className}`}>
      {links.map(link => (
        <Link
          key={link.to}
          to={link.to}
          {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="inline-flex min-h-9 items-center rounded-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}
