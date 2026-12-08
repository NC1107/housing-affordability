import { OFF_PEAK_LABEL, RUSH_HOUR_LABEL } from '../services/rushHour'

interface DriveTimeChoiceProps {
  rushHour: boolean
  onChange: (rushHour: boolean) => void
  disabled?: boolean
  testId: string
  /** Names the group for assistive tech, since the visible label sits in the caller's layout. */
  label?: string
}

const OPTIONS = [
  { rushHour: false, label: OFF_PEAK_LABEL, suffix: 'off-peak' },
  { rushHour: true, label: RUSH_HOUR_LABEL, suffix: 'rush-hour' },
] as const

/** Which estimate the drive-time slider and every other drive time uses. */
export default function DriveTimeChoice({ rushHour, onChange, disabled = false, testId, label = 'Drive time estimate' }: DriveTimeChoiceProps) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className="inline-flex overflow-hidden rounded-lg border border-edge">
      {OPTIONS.map((option, i) => (
        <button
          key={option.suffix}
          type="button"
          aria-pressed={rushHour === option.rushHour}
          disabled={disabled}
          onClick={() => onChange(option.rushHour)}
          data-testid={`${testId}-${option.suffix}`}
          className={`min-h-7 px-3 text-xs font-medium transition-colors pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-50
            ${i > 0 ? 'border-l border-edge' : ''}
            ${rushHour === option.rushHour ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-800 enabled:hover:bg-gray-50'}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
