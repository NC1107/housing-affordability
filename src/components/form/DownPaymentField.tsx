import { useEffect, useId, useState, type ReactNode } from 'react'
import type { AffordabilityInputs } from '../../types'
import { DEFAULT_AFFORDABILITY, MAX_DOWN_PCT, MIN_DOWN_PCT_INPUT } from '../../services/defaults'
import { MoneyField } from './fields'

type Mode = 'percent' | 'cash'

const MODES: ReadonlyArray<{ value: Mode; label: string }> = [
  { value: 'percent', label: 'Percent' },
  { value: 'cash', label: 'Cash' },
]

interface DownPaymentFieldProps {
  inputs: Pick<AffordabilityInputs, 'cashForDownPayment' | 'assumedDownPct'>
  onChange: (patch: Partial<AffordabilityInputs>) => void
  /** An InfoTip shown beside the label. */
  info?: ReactNode
  /** Id of a note that describes the derived down payment, for the cash field. */
  describedBy?: string
}

/**
 * A share of the price, or the cash on hand. A fixed dollar down payment would not follow the price, so the dollar
 * option is the cash a buyer holds, from which the model takes closing costs and puts the rest down.
 */
export default function DownPaymentField({ inputs, onChange, info, describedBy }: DownPaymentFieldProps) {
  const id = useId()
  const [mode, setMode] = useState<Mode>(inputs.cashForDownPayment === null ? 'percent' : 'cash')
  useEffect(() => {
    if (inputs.cashForDownPayment !== null) setMode('cash')
  }, [inputs.cashForDownPayment])

  function pick(next: Mode) {
    setMode(next)
    if (next === 'percent' && inputs.cashForDownPayment !== null) onChange({ cashForDownPayment: null })
  }

  const percent = inputs.assumedDownPct
  return (
    <div data-testid="down-payment-field">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span id={`${id}-label`} className="flex items-center gap-1 text-xs font-medium text-gray-700">
          Down payment
          {info}
        </span>
        <div role="group" aria-labelledby={`${id}-label`} className="flex overflow-hidden rounded-lg border border-edge">
          {MODES.map((option, i) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={mode === option.value}
              onClick={() => pick(option.value)}
              className={`min-h-7 px-3 text-xs font-medium transition-colors pointer-coarse:min-h-11 ${i > 0 ? 'border-l border-edge' : ''}
                ${mode === option.value ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-800 hover:bg-gray-50'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {mode === 'percent' ? (
        <div>
          <div className="flex items-center gap-3">
            <input
              id={`${id}-percent`}
              type="range"
              min={MIN_DOWN_PCT_INPUT}
              max={MAX_DOWN_PCT}
              step={1}
              value={percent}
              aria-label="Down payment percent"
              aria-valuetext={`${percent} percent`}
              onChange={(e) => onChange({ assumedDownPct: Number(e.target.value) })}
              className="range-input h-6 w-full pointer-coarse:h-11"
            />
            <output htmlFor={`${id}-percent`} data-testid="down-payment-percent" className="w-10 shrink-0 text-right text-sm font-semibold text-gray-900">{percent}%</output>
          </div>
          <p className="mt-0.5 text-xs text-gray-600">
            {percent < DEFAULT_AFFORDABILITY.assumedDownPct ? `Under ${DEFAULT_AFFORDABILITY.assumedDownPct}% adds mortgage insurance.` : `Typical is ${DEFAULT_AFFORDABILITY.assumedDownPct}%.`}
          </p>
        </div>
      ) : (
        <MoneyField
          label="Cash for down payment and closing costs"
          value={inputs.cashForDownPayment}
          onCommit={(cashForDownPayment) => onChange({ cashForDownPayment })}
          placeholder="Optional, e.g. 40,000"
          describedBy={describedBy}
          hint={`Leave empty to assume ${percent}% down.`}
        />
      )}
    </div>
  )
}
