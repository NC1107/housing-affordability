import {
  COMMUTE_DISCLAIMER,
  COMMUTE_LABEL,
  COMMUTE_STEP,
  MAX_COMMUTE_MINUTES,
  MIN_COMMUTE_MINUTES,
} from '../services/commute'
import InfoTip from './InfoTip'
import { formatNumber } from '../utils/format'
import { sliderTickLeft } from '../utils/slider'

const MIDDLE_TICK_MINUTES = 30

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
        <div className="mb-1 flex items-center gap-1">
          <label htmlFor="commute-minutes" className="text-xs font-medium text-gray-700">
            {COMMUTE_LABEL} to work: <span className="font-semibold text-blue-700">{minutes} min</span>
          </label>
          <InfoTip term="drive-time-estimate" label="About the drive time">{COMMUTE_DISCLAIMER}</InfoTip>
        </div>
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
          className="block h-4 w-full accent-blue-600 disabled:opacity-50"
        />
        <div className="relative mt-1.5 h-4 text-xs text-gray-600" aria-hidden="true">
          <span className="absolute left-0">{MIN_COMMUTE_MINUTES} min</span>
          <span className="absolute -translate-x-1/2" style={{ left: sliderTickLeft(MIDDLE_TICK_MINUTES, MIN_COMMUTE_MINUTES, MAX_COMMUTE_MINUTES) }}>
            {MIDDLE_TICK_MINUTES} min
          </span>
          <span className="absolute right-0">{MAX_COMMUTE_MINUTES} min</span>
        </div>
      </div>

      {loading && <p className="text-xs italic text-gray-600">Loading commute times...</p>}
      {message && (
        <p role="status" data-testid="commute-message" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          {message}
        </p>
      )}
      {reachableCount !== null && !loading && (
        <p data-testid="commute-count" className="text-xs font-medium text-gray-700">
          {formatNumber(reachableCount)} ZIP{reachableCount === 1 ? '' : 's'} with data within a {minutes} minute drive
        </p>
      )}
    </div>
  )
}
