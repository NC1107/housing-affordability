import { useId } from 'react'
import type { AffordabilityInputs } from '../../types'
import { useCommittedInput } from '../../hooks/useCommittedInput'
import { formatCurrency } from '../../utils/format'
import { sliderTickLeft } from '../../utils/slider'
import { AffixInput, FIELD_CLASS, formatGrouped, NumberField, parseDigits } from './fields'

const MIN_DOWN_PCT = 3
const MAX_DOWN_PCT = 50
const NO_PMI_PCT = 20

interface LoanFieldsProps {
  inputs: AffordabilityInputs
  /** Price the down payment is measured against; null while there is no income. */
  referencePrice: number | null
  onChange: (patch: Partial<AffordabilityInputs>) => void
}

function DownPaymentAmount({ inputs, referencePrice, onChange }: LoanFieldsProps) {
  const amount = referencePrice ? Math.round(referencePrice * (inputs.downPaymentPct / 100)) : null
  const { inputProps } = useCommittedInput<number | null>({
    value: amount,
    parse: (text) => ({ value: parseDigits(text) }),
    format: formatGrouped,
    onCommit: (next) => {
      if (next === null || !referencePrice) return
      const pct = Math.round((next / referencePrice) * 100)
      onChange({ downPaymentPct: Math.max(MIN_DOWN_PCT, Math.min(MAX_DOWN_PCT, pct)) })
    },
    delayMs: 700,
  })

  return (
    <div>
      <label htmlFor="down-payment-dollars" className="mb-1 block text-xs text-gray-600">Amount</label>
      <AffixInput prefix="$">
        <input
          id="down-payment-dollars"
          type="text"
          inputMode="numeric"
          disabled={!referencePrice}
          aria-describedby="down-payment-ticks"
          {...inputProps}
          className={`${FIELD_CLASS} pl-7 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400`}
        />
      </AffixInput>
    </div>
  )
}

export default function LoanFields({ inputs, referencePrice, onChange }: LoanFieldsProps) {
  const termId = useId()
  const pct = inputs.downPaymentPct

  return (
    <>
      <fieldset>
        <legend className="mb-1 block text-xs text-gray-600">Down payment</legend>
        <div className="mb-2 grid grid-cols-2 gap-3">
          <NumberField
            label="Percent"
            value={pct}
            onCommit={(downPaymentPct) => onChange({ downPaymentPct })}
            min={MIN_DOWN_PCT}
            max={MAX_DOWN_PCT}
            step={1}
            integer
            fallback={MIN_DOWN_PCT}
            suffix="%"
          />
          <DownPaymentAmount inputs={inputs} referencePrice={referencePrice} onChange={onChange} />
        </div>

        <input
          type="range"
          min={MIN_DOWN_PCT}
          max={MAX_DOWN_PCT}
          step={1}
          value={pct}
          onChange={(e) => onChange({ downPaymentPct: parseInt(e.target.value, 10) })}
          aria-label="Down payment percentage slider"
          aria-valuetext={`${pct} percent`}
          className="block h-4 w-full cursor-pointer accent-blue-600"
        />
        <div id="down-payment-ticks" className="relative mt-1.5 h-4 text-xs text-gray-500">
          <span className="absolute left-0">{MIN_DOWN_PCT}%</span>
          <span className="absolute -translate-x-1/2 font-medium" style={{ left: sliderTickLeft(NO_PMI_PCT, MIN_DOWN_PCT, MAX_DOWN_PCT) }}>{NO_PMI_PCT}%</span>
          <span className="absolute right-0">{MAX_DOWN_PCT}%</span>
        </div>
        <p className="mt-1 text-xs text-gray-500">Type a percent or an amount, or drag the slider. {NO_PMI_PCT}% or more avoids mortgage insurance (PMI).</p>
        {referencePrice !== null && (
          <p className="mt-1 text-xs text-gray-600">
            {pct}% of {formatCurrency(referencePrice)} is <span className="font-semibold text-blue-700">{formatCurrency(referencePrice * (pct / 100))}</span>
          </p>
        )}
      </fieldset>

      <NumberField
        label="Mortgage interest rate"
        value={inputs.interestRate}
        onCommit={(interestRate) => onChange({ interestRate })}
        min={0}
        max={15}
        step={0.1}
        fallback={0}
        suffix="%"
      />

      <div>
        <span id={termId} className="mb-1 block text-xs text-gray-600">Loan term</span>
        <div className="flex overflow-hidden rounded-lg border border-gray-300" role="group" aria-labelledby={termId}>
          {([30, 15] as const).map((years, i) => (
            <button
              key={years}
              type="button"
              onClick={() => onChange({ loanTermYears: years })}
              aria-pressed={inputs.loanTermYears === years}
              className={`flex-1 px-3 py-1.5 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-gray-300' : ''}
                ${inputs.loanTermYears === years ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {years} yr
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
