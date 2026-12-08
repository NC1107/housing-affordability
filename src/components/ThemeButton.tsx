import { useResolvedTheme, useThemePreference } from '../theme/useTheme'

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true, className: 'size-5' } as const

/** One icon button: pressed means dark. Toggling pins an explicit choice over the system setting. */
export default function ThemeButton() {
  const resolved = useResolvedTheme()
  const [, setPreference] = useThemePreference()
  const dark = resolved === 'dark'
  return (
    <button
      type="button"
      aria-label="Dark theme"
      aria-pressed={dark}
      title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => setPreference(dark ? 'light' : 'dark')}
      className="inline-grid size-9 shrink-0 place-items-center rounded-lg text-gray-700 hover:bg-gray-100 hover:text-gray-900 pointer-coarse:size-11"
    >
      {dark ? (
        <svg {...ICON}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg {...ICON}>
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        </svg>
      )}
    </button>
  )
}
