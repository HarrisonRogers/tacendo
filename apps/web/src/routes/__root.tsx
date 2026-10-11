import { useEffect, type ReactNode } from 'react';
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { TanStackDevtools } from '@tanstack/react-devtools';
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools';
import NotFoundPage from '../components/notFound/notFoundPage';
import ThemeProvider from '../components/theme/themeProvider';
import { Toaster } from '../components/ui/toast';
import { themeScript } from '../lib/theme';
import { captureError, initAnalytics, sanitizeUrl } from '../lib/analytics';
import { baseMeta, siteName } from '../lib/seo';
import { Analytics } from '@vercel/analytics/react';

import '../styles.css';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: siteName },
      ...baseMeta,
    ],
    links: [
      { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '32x32',
        href: '/favicon32.png',
      },
      {
        rel: 'icon',
        type: 'image/svg+xml',
        sizes: 'any',
        href: '/favicon.svg',
      },
      {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: '/appleTouchIcon.png',
      },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),
  headers: () => ({ 'Cache-Control': 'no-store' }),
  shellComponent: RootDocument,
  component: Outlet,
  notFoundComponent: NotFoundPage,
  errorComponent: RootError,
});

function RootError({ error, reset }: ErrorComponentProps) {
  useEffect(() => {
    captureError(error);
  }, [error]);

  return (
    <div role="alert">
      <p>Unable to load this page.</p>
      <button onClick={reset}>Try again</button>
    </div>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  useEffect(() => {
    initAnalytics();
  }, []);

  return (
    // The theme script sets the class and color scheme on <html> before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Here rather than in head(), which keeps one meta tag per name. */}
        <meta
          name="theme-color"
          media="(prefers-color-scheme: light)"
          content="#fafafa"
        />
        <meta
          name="theme-color"
          media="(prefers-color-scheme: dark)"
          content="#0a0a0a"
        />
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <Toaster>{children}</Toaster>
        </ThemeProvider>
        <TanStackDevtools
          config={{ position: 'bottom-right' }}
          plugins={[
            {
              name: 'TanStack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
        <Analytics
          beforeSend={(event) => ({ ...event, url: sanitizeUrl(event.url) })}
        />
      </body>
    </html>
  );
}
