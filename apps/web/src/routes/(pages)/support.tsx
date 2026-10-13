import { createFileRoute, Link } from '@tanstack/react-router';
import SupportForm from '../../components/feedback/supportForm';
import SiteFooter from '../../components/ui/siteFooter';
import { legalContactEmail } from '../../lib/legal';
import { seo } from '../../lib/seo';

export const Route = createFileRoute('/(pages)/support')({
  ssr: true,
  head: () =>
    seo({
      title: 'Support',
      description: `Get help with Tacendo, or email us at ${legalContactEmail}.`,
      path: '/support',
    }),
  component: Support,
});

function Support() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground/80">
      <header className="border-b border-border/50">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="font-heading text-lg font-medium tracking-tight text-foreground"
          >
            Tacendo
          </Link>
          <Link
            to="/chat"
            className="rounded-full border border-input bg-foreground/10 px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Start chatting
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:px-6 md:py-14">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Support
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-muted-foreground">
          Send us a message and we’ll reply by email. You can also write to{' '}
          <a
            href={`mailto:${legalContactEmail}`}
            className="text-foreground underline underline-offset-4 hover:text-brand"
          >
            {legalContactEmail}
          </a>
          .
        </p>
        <div className="relative mt-8">
          <SupportForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
