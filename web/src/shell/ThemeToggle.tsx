import { useTheme } from '../theme/theme'
import { MoonIcon, SunIcon } from '../ui/icons'

export function ThemeToggle() {
  const [theme, setTheme] = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
      onClick={() => setTheme(next)}
      className="inline-flex min-h-6 min-w-6 items-center justify-center px-2 py-1 text-signbar-ink font-sign text-sm font-semibold uppercase tracking-wider"
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  )
}
