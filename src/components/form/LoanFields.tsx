import { useId } from 'react'
import type { AffordabilityInputs } from '../../types'
import { financePurchase } from '../../services/mortgage'
import { formatCurrency } from '../../utils/format'
import InfoTip from '../InfoTip'
import { MoneyField, NumberField } from './fields'

interface LoanFieldsProps {
  inputs: AffordabilityInputs
  /** Price the derived down payment is shown for; null while there is no income. */
  referencePrice: number | null
  onChange: (patch: Partial<AffordabilityInputs>) => void
}

function DownPaymentSummary({ inputs, referencePrice }: Pick<LoanFieldsProps, 'inputs' | 'referencePrice'>) {
  if (inputs.cashForDownPayment === null) {
    return <p id="down-payment-note" className="sr-only">No cash entered, so {inputs.assumedDownPct}% down is assumed.</p>
  }
  if (!referencePrice) return <p id="down-payment-note" className="sr-only">Down payment shown once you enter an income.</p>
  const financing = financePurchase(referencePrice, inputs)
  return (
    <p id="down-payment-note" data-testid="down-payment-derived" className="mt-1 text-xs text-gray-700">
      {financing.downPct.toFixed(1)}% down is <span className="font-semibold text-blue-700">{formatCurrency(financing.downPayment)}</span>
      {' '}at {formatCurrency(referencePrice)}, plus {formatCurrency(financing.closingCosts)} closing costs
    </p>
  )
}

export default function LoanFields({ inputs, referencePrice, onChange }: LoanFieldsProps) {
  const termId = useId()

  return (
    <>
      <div>
        <MoneyField
          label="Cash for down payment and closing costs"
          value={inputs.cashForDownPayment}
          onCommit={(cashForDownPayment) => onChange({ cashForDownPayment })}
          placeholder="Optional, e.g. 40,000"
          describedBy="down-payment-note"
          info={
            <InfoTip term="pmi" label="About down payment and cash">
              With no cash entered, {inputs.assumedDownPct}% down is assumed. Enter your cash to limit prices to what you can close. Under 20% down adds private mortgage insurance.
            </InfoTip>
          }
        />
        <DownPaymentSummary inputs={inputs} referencePrice={referencePrice} />
      </div>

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
        <span id={termId} className="mb-1 block text-xs font-medium text-gray-700">Loan term</span>
        <div className="flex overflow-hidden rounded-lg border border-gray-300" role="group" aria-labelledby={termId}>
          {([30, 15] as const).map((years, i) => (
            <button
              key={years}
              type="button"
              onClick={() => onChange({ loanTermYears: years })}
              aria-pressed={inputs.loanTermYears === years}
              className={`ctl flex-1 px-3 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-gray-300' : ''}
                ${inputs.loanTermYears === years ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-800 hover:bg-gray-50'}`}
            >
              {years} yr
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
