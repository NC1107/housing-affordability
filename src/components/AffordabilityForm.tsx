import { useState } from 'react'
import type { AffordabilityInputs } from '../types'
import { calculateComfortablePrice, calculateFullMonthlyPayment, calculateMaxHomePrice, getPriceLimits } from '../services/mortgage'
import { describeDebtImpact, getHousingBudget, type HousingBudget } from '../services/budget'
import { describeDti } from '../services/defaults'
import type { LocalCosts } from '../services/localCosts'
import { STATE_CODES, type FilingStatus, type StateCode } from '../services/tax'
import { stateName } from '../utils/stateNames'
import { formatCurrency } from '../utils/format'
import { FIELD_CLASS } from './form/fields'
import LoanFields from './form/LoanFields'
import AdvancedFields from './form/AdvancedFields'
import ManualPriceField from './form/ManualPriceField'
import InfoTip from './InfoTip'
import { MoneyField } from './form/fields'

interface AffordabilityFormProps {
  inputs: AffordabilityInputs
  /** The same inputs with the state of residence resolved from the work ZIP or selected state. */
  effectiveInputs: AffordabilityInputs
  /** Where the automatic state of residence comes from, shown while no state is chosen. */
  autoStateSource: string | null
  /** Price used for the down payment amount and the cost breakdown. */
  maxPrice: number | null
  /** Property tax and insurance for the area in view, from the county or state data. */
  local: LocalCosts
  onChange: (patch: Partial<AffordabilityInputs>) => void
}

const FILING_OPTIONS: { value: FilingStatus; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'married_joint', label: 'Married filing jointly' },
  { value: 'head_of_household', label: 'Head of household' },
]

const CASH_CUSHION_WARNING = 500

function TakeHome({ budget }: { budget: HousingBudget }) {
  const { takeHome } = budget
  return (
    <div data-testid="take-home" className="space-y-1 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">Estimated take-home</span>
        <span className="font-semibold text-gray-900">{formatCurrency(takeHome.takeHomeMonthly)}/mo</span>
      </div>
      <div className="flex justify-between text-gray-500">
        <span>Federal income tax</span><span>{formatCurrency(takeHome.federal)}/yr</span>
      </div>
      <div className="flex justify-between text-gray-500">
        <span>Social Security and Medicare</span>
        <span>{formatCurrency(takeHome.socialSecurity + takeHome.medicare + takeHome.additionalMedicare)}/yr</span>
      </div>
      <div className="flex justify-between text-gray-500">
        <span>State income tax</span>
        <span>{budget.stateTaxIncluded ? `${formatCurrency(takeHome.state)}/yr` : 'not included'}</span>
      </div>
      <div className="text-gray-500">
        {Math.round(takeHome.effectiveRate * 100)}% of gross goes to tax.
        {!budget.stateTaxIncluded && ' Pick a state, set a work ZIP or open a state to include state tax.'}
        {' '}Local taxes, credits and deductions are not modeled.
      </div>
    </div>
  )
}

function CashFlow({ inputs, budget }: { inputs: AffordabilityInputs; budget: HousingBudget }) {
  if (!inputs.includeSpending || inputs.monthlySpending <= 0) return null
  const housingAndDebts = budget.comfortableMonthly + inputs.monthlyDebts
  const remaining = budget.takeHome.takeHomeMonthly - housingAndDebts - inputs.monthlySpending
  return (
    <div className="border-t border-blue-200 pt-2">
      <div className="mb-1 text-xs font-medium text-gray-600">Cash flow at the comfortable budget</div>
      <div className="flex justify-between text-xs text-gray-500"><span>Take-home pay</span><span>{formatCurrency(budget.takeHome.takeHomeMonthly)}</span></div>
      <div className="flex justify-between text-xs text-gray-500"><span>Housing and debts</span><span>-{formatCurrency(housingAndDebts)}</span></div>
      <div className="flex justify-between text-xs text-gray-500"><span>Monthly spending</span><span>-{formatCurrency(inputs.monthlySpending)}</span></div>
      <div className={`mt-1 flex justify-between border-t border-gray-200 pt-1 text-xs font-medium ${remaining >= 0 ? 'text-green-700' : 'text-red-700'}`}>
        <span>Remaining for savings</span><span>{formatCurrency(remaining)}</span>
      </div>
      {remaining >= 0 && remaining < CASH_CUSHION_WARNING && (
        <div className="mt-1 text-xs text-amber-700">Less than {formatCurrency(CASH_CUSHION_WARNING)} a month of cushion</div>
      )}
      {remaining < 0 && <div className="mt-1 text-xs text-red-700">Negative cash flow, not sustainable</div>}
    </div>
  )
}

function RentResults({ inputs, budget }: { inputs: AffordabilityInputs; budget: HousingBudget }) {
  return (
    <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3" data-testid="rent-results">
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">Comfortable rent</span>
        <span className="font-semibold text-gray-900">{formatCurrency(budget.comfortableMonthly)}/mo</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">Max rent</span>
        <span className="font-semibold text-gray-900">{formatCurrency(budget.lenderMaxMonthly)}/mo</span>
      </div>
      <CashFlow inputs={inputs} budget={budget} />
      <div className="text-xs text-gray-500">
        Comfortable is {inputs.comfortPct}% of take-home pay. Max rent follows the {describeDti(inputs)} debt-to-income limit on gross income.
      </div>
    </div>
  )
}

interface BuyResultsProps {
  inputs: AffordabilityInputs
  effectiveInputs: AffordabilityInputs
  budget: HousingBudget
  maxPrice: number
  local: LocalCosts
  onChange: AffordabilityFormProps['onChange']
}

function BuyResults({ inputs, effectiveInputs, budget, maxPrice, local, onChange }: BuyResultsProps) {
  const breakdown = calculateFullMonthlyPayment(maxPrice, effectiveInputs, local)
  const limits = getPriceLimits(effectiveInputs, local)
  const debtImpact = describeDebtImpact(effectiveInputs)
  const rows: Array<[string, number]> = [
    ['Principal & interest', breakdown.principal],
    ['Property tax', breakdown.tax],
    ['Insurance', breakdown.insurance],
    ['PMI', breakdown.pmi],
    ['HOA', breakdown.hoa],
    ['Other debts (not in housing cost)', inputs.monthlyDebts],
  ]

  return (
    <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3" data-testid="buy-results">
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">
          Comfortable price
          <span className="ml-1">
            <InfoTip term="lender-max" label="About the lender max and affordable tiers">
              Lender max ({describeDti(inputs)}): {debtImpact?.reason}
              {' '}Property tax {local.propertyTaxRate.toFixed(2)}% and insurance {formatCurrency(local.annualInsurance)} a year for this area{inputs.propertyTaxRate !== null || inputs.annualInsurance !== null ? ' unless you set your own' : ''}.
              {' '}Affordable means within {inputs.comfortPct}% of take-home pay.
              {inputs.includeSpending && inputs.monthlySpending > 0 && ' Tiers are lowered when cash flow after living expenses is thin.'}
            </InfoTip>
          </span>
        </span>
        <span className="font-semibold text-gray-900">{formatCurrency(calculateComfortablePrice(effectiveInputs, local))}</span>
      </div>
      <div className="-mt-1 text-xs text-gray-500">
        {inputs.comfortPct}% of take-home: {formatCurrency(budget.comfortableMonthly)}/mo
      </div>

      <ManualPriceField
        manualMaxPrice={inputs.manualMaxPrice}
        calculatedMaxPrice={calculateMaxHomePrice(effectiveInputs, local)}
        onChange={(manualMaxPrice) => onChange({ manualMaxPrice })}
      />

      {limits?.cashLimited && (
        <div data-testid="cash-limited" className="text-xs text-amber-800">
          Your cash limits the maximum: closing costs and a 3% down payment must fit in {formatCurrency(inputs.cashForDownPayment ?? 0)}.
        </div>
      )}
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">Monthly at max</span>
        <span className="font-semibold text-gray-900">{formatCurrency(breakdown.total)}/mo</span>
      </div>
      <div className="-mt-1 text-xs text-gray-500">
        {breakdown.downPct.toFixed(1)}% down ({formatCurrency(breakdown.downPayment)}) plus {formatCurrency(breakdown.closingCosts)} closing costs
      </div>
      <div className="space-y-0.5 border-t border-blue-200 pt-1.5">
        {rows.filter(([, amount]) => amount > 0).map(([label, amount]) => (
          <div key={label} className="flex justify-between text-xs text-gray-500">
            <span>{label}</span><span>{formatCurrency(amount)}</span>
          </div>
        ))}
      </div>

      <CashFlow inputs={inputs} budget={budget} />

    </div>
  )
}

export default function AffordabilityForm({ inputs, effectiveInputs, autoStateSource, maxPrice, local, onChange }: AffordabilityFormProps) {
  const [showAdvanced, setShowAdvanced] = useState(false)
  const budget = getHousingBudget(effectiveInputs)
  const isRent = inputs.tenure === 'rent'

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="filing-status" className="mb-1 block text-xs text-gray-600">Filing status</label>
          <select
            id="filing-status"
            value={inputs.filingStatus}
            onChange={(e) => onChange({ filingStatus: e.target.value as FilingStatus })}
            className={FIELD_CLASS}
          >
            {FILING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="residence-state" className="mb-1 block text-xs text-gray-600">State of residence</label>
          <select
            id="residence-state"
            value={inputs.residenceState ?? ''}
            onChange={(e) => onChange({ residenceState: (e.target.value || null) as StateCode | null })}
            className={FIELD_CLASS}
          >
            <option value="">{autoStateSource ? `Auto (${autoStateSource})` : 'Auto (not set)'}</option>
            {STATE_CODES.map((code) => <option key={code} value={code}>{stateName(code)}</option>)}
          </select>
        </div>
      </div>

      {budget && <TakeHome budget={budget} />}

      <div>
        <span className="mb-1 block text-xs text-gray-600" id="tenure-label">Looking to</span>
        <div className="flex overflow-hidden rounded-lg border border-gray-300" role="group" aria-labelledby="tenure-label">
          {(['buy', 'rent'] as const).map((t, i) => (
            <button
              key={t}
              type="button"
              onClick={() => onChange({ tenure: t })}
              aria-pressed={inputs.tenure === t}
              className={`flex-1 px-3 py-1.5 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-gray-300' : ''}
                ${inputs.tenure === t ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {t === 'buy' ? 'Buy' : 'Rent'}
            </button>
          ))}
        </div>
      </div>

      {!isRent && <LoanFields inputs={inputs} referencePrice={maxPrice} onChange={onChange} />}

      <MoneyField
        label="Current rent (optional)"
        value={inputs.currentRent}
        onCommit={(currentRent) => onChange({ currentRent })}
        placeholder="e.g. 1,800"
        hint={isRent ? undefined : 'Compares what you pay now with the monthly cost to buy in a ZIP.'}
      />

      <button
        type="button"
        onClick={() => setShowAdvanced(!showAdvanced)}
        aria-expanded={showAdvanced}
        aria-controls="advanced-settings"
        className="text-xs font-medium text-blue-700 hover:text-blue-900"
      >
        {showAdvanced ? 'Hide' : 'Show'} Advanced Settings
        <span className="ml-1" aria-hidden="true">{showAdvanced ? '▲' : '▼'}</span>
      </button>
      {showAdvanced && <AdvancedFields inputs={inputs} local={local} onChange={onChange} />}

      {budget && isRent && <RentResults inputs={effectiveInputs} budget={budget} />}
      {budget && !isRent && maxPrice !== null && (
        <BuyResults inputs={inputs} effectiveInputs={effectiveInputs} budget={budget} maxPrice={maxPrice} local={local} onChange={onChange} />
      )}
    </div>
  )
}
