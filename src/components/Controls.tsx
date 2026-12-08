import {
  COMMUTE_DISCLAIMER,
  COMMUTE_LABEL,
  COMMUTE_STEP,
  MAX_COMMUTE_MINUTES,
  MIN_COMMUTE_MINUTES,
} from '../services/commute'
import { RUSH_HOUR_DISCLAIMER, RUSH_HOUR_LABEL } from '../services/rushHour'
import type { RushHourState } from '../hooks/useRushHourEstimate'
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
  rushHour: boolean
  rushHourState: RushHourState
  onRushHourChange: (value: boolean) => void
  disabled?: boolean
}

export default function Controls({ minutes, onMinutesChange, loading, message, reachableCount, rushHour, rushHourState, onRushHourChange, disabled }: ControlsProps) {
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 flex items-center gap-1">
          <label htmlFor="commute-minutes" className="text-xs font-medium text-gray-700">
            {rushHour ? 'Rush hour drive' : COMMUTE_LABEL} to work: <span className="font-semibold text-blue-700">{minutes} min</span>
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
        <div className="mt-1 flex items-center gap-1">
          <label className="flex min-h-6 cursor-pointer items-center gap-2 text-xs font-medium text-gray-700 pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={rushHour}
              onChange={(e) => onRushHourChange(e.target.checked)}
              disabled={disabled}
              data-testid="rush-hour-toggle"
              className="size-4 accent-blue-600"
            />
            {RUSH_HOUR_LABEL}
          </label>
          <InfoTip term="rush-hour-estimate" label="About the rush hour estimate">{RUSH_HOUR_DISCLAIMER}</InfoTip>
          {rushHourState.status === 'loading' && <span className="text-xs italic text-gray-600">Loading...</span>}
          {rushHourState.status === 'ready' && (
            <span data-testid="rush-hour-area" className="min-w-0 truncate text-xs text-gray-600">
              {rushHourState.estimate.tti === null ? 'No rush hour data here' : `Area index ${rushHourState.estimate.tti.toFixed(2)}`}
            </span>
          )}
        </div>
      </div>

      {rushHourState.status === 'unavailable' && (
        <p role="status" data-testid="rush-hour-message" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          Rush hour estimates are not available right now, so drive times show without them.
        </p>
      )}
      {loading && <p className="text-xs italic text-gray-600">Loading commute times...</p>}
      {message && (
        <p role="status" data-testid="commute-message" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          {message}
        </p>
      )}
      {reachableCount !== null && !loading && (
        <p data-testid="commute-count" className="text-xs font-medium text-gray-700">
          {formatNumber(reachableCount)} ZIP{reachableCount === 1 ? '' : 's'} with data within a {minutes} minute {rushHour ? 'rush hour ' : ''}drive
        </p>
      )}
    </div>
  )
}
