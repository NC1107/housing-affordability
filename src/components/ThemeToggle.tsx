import type { ReactNode } from 'react'
import type { ThemePreference } from '../theme/theme'
import { useThemePreference } from '../theme/useTheme'

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true, className: 'h-4 w-4' } as const

const OPTIONS: { value: ThemePreference; label: string; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'Light',
    icon: (
      <svg {...ICON}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    ),
  },
  {
    value: 'system',
    label: 'System',
    icon: (
      <svg {...ICON}>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" />
      </svg>
    ),
  },
  {
    value: 'dark',
    label: 'Dark',
    icon: (
      <svg {...ICON}>
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      </svg>
    ),
  },
]

export default function ThemeToggle() {
  const [preference, setPreference] = useThemePreference()

  return (
    <div role="group" aria-label="Color theme" className="inline-flex shrink-0 rounded-full border border-gray-300 bg-white p-0.5">
      {OPTIONS.map(({ value, label, icon }) => {
        const active = preference === value
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            aria-label={label}
            title={`${label} theme`}
            onClick={() => setPreference(value)}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1
              ${active ? 'bg-gray-900 text-gray-50' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
          >
            {icon}
          </button>
        )
      })}
    </div>
  )
}
