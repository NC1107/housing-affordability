import {
  COMMUTE_DISCLAIMER,
  COMMUTE_STEP,
  MAX_COMMUTE_MINUTES,
  MIN_COMMUTE_MINUTES,
} from '../services/commute'

interface ControlsProps {
  minutes: number
  onMinutesChange: (minutes: number) => void
  loading: boolean
  message: string | null
  reachableCount: number | null
  disabled?: boolean
}

export default function Controls({ minutes, onMinutesChange, loading, message, reachableCount, disabled }: ControlsProps) {
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="commute-minutes" className="block text-sm font-medium text-gray-700 mb-1">
          Drive time to work: <span className="font-semibold text-blue-600">{minutes} min</span>
        </label>
        <input
          id="commute-minutes"
          type="range"
          min={MIN_COMMUTE_MINUTES}
          max={MAX_COMMUTE_MINUTES}
          step={COMMUTE_STEP}
          value={minutes}
          onChange={(e) => onMinutesChange(parseInt(e.target.value, 10))}
          disabled={disabled}
          aria-valuetext={`${minutes} minutes`}
          className="w-full accent-blue-600 disabled:opacity-50"
        />
        <div className="flex justify-between text-xs text-gray-500 mt-1">
          <span>{MIN_COMMUTE_MINUTES} min</span>
          <span>30 min</span>
          <span>{MAX_COMMUTE_MINUTES} min</span>
        </div>
      </div>

      <p className="text-xs text-gray-500">{COMMUTE_DISCLAIMER}</p>

      {loading && <p className="text-xs text-gray-500 italic">Loading commute times...</p>}
      {message && (
        <p role="status" data-testid="commute-message" className="text-xs rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-800">
          {message}
        </p>
      )}
      {reachableCount !== null && !loading && (
        <p data-testid="commute-count" className="text-xs font-medium text-gray-700">
          {reachableCount.toLocaleString()} ZIP{reachableCount === 1 ? '' : 's'} within a {minutes} minute drive
        </p>
      )}
    </div>
  )
}
