import type { AffordabilityInputs } from '../../types'
import { describeDebtImpact, type HousingBudget } from '../../services/budget'
import { describeDti } from '../../services/defaults'
import type { LocalCosts } from '../../services/localCosts'
import { calculateFullMonthlyPayment, getPriceLimits } from '../../services/mortgage'
import { formatCurrency } from '../../utils/format'
import InfoTip from '../InfoTip'

const CASH_CUSHION_WARNING = 500

function CashFlow({ inputs, budget }: { inputs: AffordabilityInputs; budget: HousingBudget }) {
  if (!inputs.includeSpending || inputs.monthlySpending <= 0) return null
  const housingAndDebts = budget.comfortableMonthly + inputs.monthlyDebts
  const remaining = budget.takeHome.takeHomeMonthly - housingAndDebts - inputs.monthlySpending
  return (
    <div className="border-t border-gray-200 pt-2 text-xs text-gray-700">
      <div className="mb-1 font-medium text-gray-800">Cash flow at the comfortable budget</div>
      <Row label="Take-home pay" value={formatCurrency(budget.takeHome.takeHomeMonthly)} />
      <Row label="Housing and debts" value={`-${formatCurrency(housingAndDebts)}`} />
      <Row label="Monthly spending" value={`-${formatCurrency(inputs.monthlySpending)}`} />
      <div className={`mt-1 flex justify-between border-t border-gray-200 pt-1 font-medium ${remaining >= 0 ? 'text-green-700' : 'text-red-700'}`}>
        <span>Remaining for savings</span>
        <span>{formatCurrency(remaining)}</span>
      </div>
      {remaining >= 0 && remaining < CASH_CUSHION_WARNING && <div className="mt-1 text-amber-800">Less than {formatCurrency(CASH_CUSHION_WARNING)} a month of cushion</div>}
      {remaining < 0 && <div className="mt-1 text-red-700">Negative cash flow, not sustainable</div>}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

interface BudgetDetailsProps {
  inputs: AffordabilityInputs
  effectiveInputs: AffordabilityInputs
  budget: HousingBudget
  maxPrice: number | null
  local: LocalCosts
}

/** The monthly math behind the headline numbers, kept out of the way until asked for. */
export default function BudgetDetails({ inputs, effectiveInputs, budget, maxPrice, local }: BudgetDetailsProps) {
  if (inputs.tenure === 'rent') {
    return (
      <div className="space-y-2 text-sm" data-testid="rent-results">
        <div className="flex justify-between"><span className="text-gray-700">Comfortable rent</span><span className="font-semibold text-gray-900">{formatCurrency(budget.comfortableMonthly)}/mo</span></div>
        <div className="flex justify-between"><span className="text-gray-700">Max rent</span><span className="font-semibold text-gray-900">{formatCurrency(budget.lenderMaxMonthly)}/mo</span></div>
        <p className="flex items-center gap-1 text-xs text-gray-700">
          {inputs.comfortPct}% of take-home pay
          <InfoTip label="About comfortable and max rent">
            {`Comfortable is ${inputs.comfortPct}% of take-home pay. Max rent follows the ${describeDti(inputs)} debt-to-income limit on gross income.`}
          </InfoTip>
        </p>
        <CashFlow inputs={inputs} budget={budget} />
      </div>
    )
  }
  if (maxPrice === null) return null
  const breakdown = calculateFullMonthlyPayment(maxPrice, effectiveInputs, local)
  const limits = getPriceLimits(effectiveInputs, local)
  const debtImpact = describeDebtImpact(effectiveInputs)
  const rows: Array<[string, number]> = [
    ['Principal and interest', breakdown.principal],
    ['Property tax', breakdown.tax],
    ['Insurance', breakdown.insurance],
    ['Mortgage insurance', breakdown.pmi],
    ['HOA', breakdown.hoa],
    ['Other debts (not in housing cost)', inputs.monthlyDebts],
  ]
  return (
    <div className="space-y-2 text-sm" data-testid="buy-results">
      <div className="flex justify-between">
        <span className="flex items-center gap-1 text-gray-700">
          Comfortable monthly
          <InfoTip term="lender-max" label="About the lender max and affordable tiers">
            Lender max ({describeDti(inputs)}): {debtImpact?.reason}
            {' '}Property tax {local.propertyTaxRate.toFixed(2)}% and insurance {formatCurrency(local.annualInsurance)} a year for this area{inputs.propertyTaxRate !== null || inputs.annualInsurance !== null ? ' unless you set your own' : ''}.
            {` Affordable means within ${inputs.comfortPct}% of take-home pay.`}
            {inputs.includeSpending && inputs.monthlySpending > 0 && ' Tiers are lowered when cash flow after living expenses is thin.'}
          </InfoTip>
        </span>
        <span className="font-semibold text-gray-900">{formatCurrency(budget.comfortableMonthly)}/mo</span>
      </div>
      {limits?.cashLimited && (
        <div data-testid="cash-limited" className="text-xs text-amber-800">
          Your cash limits the maximum: closing costs and a 3% down payment must fit in {formatCurrency(inputs.cashForDownPayment ?? 0)}.
        </div>
      )}
      <div className="flex justify-between"><span className="text-gray-700">Monthly at lender max</span><span className="font-semibold text-gray-900">{formatCurrency(breakdown.total)}/mo</span></div>
      <p className="text-xs text-gray-700">
        {breakdown.downPct.toFixed(1)}% down ({formatCurrency(breakdown.downPayment)}) plus {formatCurrency(breakdown.closingCosts)} closing costs
      </p>
      <div className="space-y-0.5 border-t border-gray-200 pt-1.5 text-xs text-gray-700">
        {rows.filter(([, amount]) => amount > 0).map(([label, amount]) => <Row key={label} label={label} value={formatCurrency(amount)} />)}
      </div>
      <CashFlow inputs={inputs} budget={budget} />
    </div>
  )
}
