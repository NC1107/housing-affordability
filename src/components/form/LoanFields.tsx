import type { AffordabilityInputs } from '../../types'
import { financePurchase } from '../../services/mortgage'
import { formatCurrency } from '../../utils/format'
import InfoTip from '../InfoTip'
import DownPaymentField from './DownPaymentField'
import LoanTermChoice from './LoanTermChoice'
import MortgageRateField from './MortgageRateField'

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
      At the lender max of {formatCurrency(referencePrice)}, your cash is a {formatCurrency(financing.downPayment)} down payment ({financing.downPct.toFixed(1)}%)
      {' '}plus {formatCurrency(financing.closingCosts)} closing costs.
    </p>
  )
}

export default function LoanFields({ inputs, referencePrice, onChange }: LoanFieldsProps) {
  return (
    <>
      <div>
        <DownPaymentField
          inputs={inputs}
          onChange={onChange}
          describedBy="down-payment-note"
          info={
            <InfoTip term="pmi" label="About down payment and cash">
              With no cash entered, {inputs.assumedDownPct}% down is assumed. Enter your cash to limit prices to what you can close. Under 20% down adds private mortgage insurance.
            </InfoTip>
          }
        />
        <DownPaymentSummary inputs={inputs} referencePrice={referencePrice} />
      </div>

      <MortgageRateField rate={inputs.interestRate} termYears={inputs.loanTermYears} onChange={(interestRate) => onChange({ interestRate })} />

      <LoanTermChoice value={inputs.loanTermYears} onChange={(loanTermYears) => onChange({ loanTermYears })} />
    </>
  )
}
