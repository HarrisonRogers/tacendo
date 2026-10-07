import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs'
import { useTheme } from '../theme/themeProvider'
import { isTheme, type Theme } from '../../lib/theme'

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
] satisfies { value: Theme, label: string, icon: typeof SunIcon }[]

// Applies as soon as it's picked; there's nothing to submit.
export default function ThemeTabs({ labelledBy }: { labelledBy: string }) {
  const { theme, setTheme } = useTheme()
  return (
    <Tabs value={theme} onValueChange={value => { if (isTheme(value)) setTheme(value) }} className="mt-4">
      <TabsList aria-labelledby={labelledBy} className="w-full">
        {THEME_OPTIONS.map(option => (
          <TabsTrigger key={option.value} value={option.value}>
            <option.icon aria-hidden />
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
