export type Theme = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

// Colors for canvas effects, which can't read CSS variables. Keep them in sync
// with the matching tokens in src/styles.css. `ink` is a mid gray nudged toward
// `brand`, so the backdrop reads as on-brand without competing with content.
export const canvasColors = {
  light: { background: '#fafafa', ink: '#8d85ad', highlight: '#0a0a0a', brand: '#6d4ae8' },
  dark: { background: '#0a0a0a', ink: '#9a92b4', highlight: '#ffffff', brand: '#b39dff' },
} satisfies Record<ResolvedTheme, Record<string, string>>

// Inlined in <head> so the saved theme applies before the first paint. Mirrors
// readTheme and applyTheme below.
export const themeScript = `(function(){var t='system';try{t=localStorage.getItem('${THEME_STORAGE_KEY}')||t}catch(e){}var d=t==='dark'||(t!=='light'&&matchMedia('${DARK_QUERY}').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light'})()`

const listeners = new Set<() => void>()
// Used when storage is blocked, so a choice still applies until the page reloads.
let unsavedTheme: Theme = 'system'

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark' || value === 'system'
}

// Stored per browser, since it's a display preference and applies before sign-in.
export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(stored) ? stored : 'system'
  } catch {
    return unsavedTheme
  }
}

export function resolveTheme(theme: Theme = readTheme()): ResolvedTheme {
  if (theme !== 'system') return theme
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

function applyTheme() {
  const dark = resolveTheme() === 'dark'
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
}

function notify() {
  applyTheme()
  listeners.forEach(listener => listener())
}

export function setTheme(theme: Theme) {
  unsavedTheme = theme
  try {
    if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage is blocked; readTheme falls back to unsavedTheme.
  }
  notify()
}

let media: MediaQueryList | null = null

function onStorage(event: StorageEvent) {
  if (event.key === THEME_STORAGE_KEY || event.key === null) notify()
}

// Follows theme changes from this tab, other tabs, and the system setting.
// Subscribers share one set of window listeners.
export function subscribeTheme(listener: () => void) {
  // The same MediaQueryList must be used to remove the listener.
  media ??= window.matchMedia(DARK_QUERY)
  const query = media
  if (listeners.size === 0) {
    query.addEventListener('change', notify)
    window.addEventListener('storage', onStorage)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    query.removeEventListener('change', notify)
    window.removeEventListener('storage', onStorage)
  }
}
