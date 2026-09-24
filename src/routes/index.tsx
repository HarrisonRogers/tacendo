import { Await, createFileRoute } from '@tanstack/react-router'
import { getSiteInfo } from '../functions/site'

export const Route = createFileRoute('/')({
  ssr: true,
  loader: () => ({ site: getSiteInfo() }),
  component: Home,
})

function Home() {
  const { site } = Route.useLoaderData()

  return (
    <main style={{ maxWidth: 640, margin: '80px auto', padding: '0 24px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.6 }}>
      <h1>Private AI</h1>
      <p>The starting point for your private chat app.</p>
      <Await promise={site} fallback={<p>Loading…</p>}>
        {() => <p>TanStack Start is set up. More coming soon.</p>}
      </Await>
    </main>
  )
}
