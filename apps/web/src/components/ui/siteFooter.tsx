import { Link } from '@tanstack/react-router'
import { legalContactEmail } from '../../lib/legal'
import LegalLinks from './legalLinks'

export default function SiteFooter() {
  return (
    <footer className="border-t border-border/50">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-6 text-[13px] text-muted-foreground sm:px-6">
        <span>Tacendo</span>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Link to="/docs" className="inline-flex min-h-9 items-center rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            Security docs
          </Link>
          <LegalLinks />
          <Link to="/support" className="inline-flex min-h-9 items-center rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            Support
          </Link>
          <a href={`mailto:${legalContactEmail}`} className="inline-flex min-h-9 items-center rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            Contact us: {legalContactEmail}
          </a>
        </div>
      </div>
    </footer>
  )
}
