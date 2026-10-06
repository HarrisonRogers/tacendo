import { Link } from '@tanstack/react-router'

const links = [
  { to: '/terms', label: 'Terms & conditions' },
  { to: '/privacy', label: 'Privacy policy' },
] as const

export default function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-1 ${className}`}>
      {links.map(link => (
        <Link
          key={link.to}
          to={link.to}
          className="inline-flex min-h-9 items-center rounded-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}
