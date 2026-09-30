import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { readTheme, resolveTheme, setTheme, subscribeTheme, type ResolvedTheme, type Theme } from '../../lib/theme'

type ThemeContextValue = {
  // The saved choice, which may follow the system setting.
  theme: Theme
  // The theme actually shown.
  resolvedTheme: ResolvedTheme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

// The server can't know the saved theme, so it renders the dark defaults; the
// client switches to the real values right after hydration. The page itself
// is already themed by the inline script in the root route.
const serverTheme = (): Theme => 'system'
const serverResolvedTheme = (): ResolvedTheme => 'dark'
const clientResolvedTheme = () => resolveTheme()

export default function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme)
  const resolvedTheme = useSyncExternalStore(subscribeTheme, clientResolvedTheme, serverResolvedTheme)
  const value = useMemo(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within ThemeProvider')
  return context
}
