import type { ReactNode } from 'react';
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import AuthProvider from '../components/auth/authProvider';
import { Toaster } from '../components/ui/toast';

import '../styles.css';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Private AI' },
    ],
  }),
  headers: () => ({ 'Cache-Control': 'no-store' }),
  shellComponent: RootDocument,
  component: Outlet,
  notFoundComponent: () => <p>Page not found.</p>,
  errorComponent: ({ reset }) => (
    <div role="alert">
      <p>Unable to load this page.</p>
      <button onClick={reset}>Try again</button>
    </div>
  ),
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <AuthProvider>
          <Toaster>{children}</Toaster>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
