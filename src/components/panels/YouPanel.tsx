import { useState } from 'react'
import Chevron from '../Chevron'
import type { AffordabilityInputs, WorkLocation } from '../../types'
import type { HousingBudget } from '../../services/budget'
import type { LocalCosts } from '../../services/localCosts'
import { STATE_CODES, type FilingStatus, type StateCode } from '../../services/tax'
import { formatCurrency } from '../../utils/format'
import { stateName } from '../../utils/stateNames'
import { describeTaxStateSource, type TaxStateChoice } from '../../services/taxState'
import { FIELD_CLASS, MoneyField, NumberField } from '../form/fields'
import AdvancedFields from '../form/AdvancedFields'
import IncomeField from '../form/IncomeField'
import LoanFields from '../form/LoanFields'
import Controls from '../Controls'
import InfoTip from '../InfoTip'
import WorkLocationField from '../WorkLocationField'
import ZipField from '../ZipField'
import type { RushHourState } from '../../hooks/useRushHourEstimate'

const FILING_OPTIONS: { value: FilingStatus; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'married_joint', label: 'Married filing jointly' },
  { value: 'head_of_household', label: 'Head of household' },
]

export interface YouPanelProps {
  userInputs: AffordabilityInputs
  /** Inputs with the state of residence resolved from the open state or work ZIP. */
  formInputs: AffordabilityInputs
  /** The state used for tax while the visitor leaves the state on Auto, and where it came from. */
  autoTaxState: TaxStateChoice | null
  /** Explains a state whose tax is not modeled, such as Puerto Rico. */
  taxNote?: string | null
  maxPrice: number | null
  local: LocalCosts
  budget: HousingBudget | null
  onInputsChange: (patch: Partial<AffordabilityInputs>) => void
  workLocation: WorkLocation | null
  onWorkZipSubmit: (zip: string) => Promise<string | null>
  onWorkZipClear: () => void
  commuteMinutes: number
  maxCommuteMinutes: number
  onCommuteMinutes: (minutes: number) => void
  rushHour: boolean
  rushHourState: RushHourState
  onRushHour: (value: boolean) => void
  commuteLoading: boolean
  commuteMessage: string | null
  reachableCount: number | null
  commuteAvailable: boolean
  currentZip: string | null
  onCurrentZip: (zip: string | null) => void
  /** Reopens the guided setup; omitted where another control already offers it. */
  onStartGuidedSetup?: () => void
}

export function GuidedSetupButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="ctl w-full rounded-lg border border-edge bg-white px-3 text-sm font-medium text-blue-700 hover:bg-gray-50">
      Start guided setup
    </button>
  )
}

/** The quiet form for someone who has already been through the setup; it takes no row of its own. */
export function RedoGuidedSetupLink({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`touch-target inline-flex items-center rounded text-xs font-medium text-gray-600 underline-offset-2 hover:text-gray-900 hover:underline ${className}`}>
      Redo guided setup
    </button>
  )
}

function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const labelId = `seg-${label.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <div>
      <span id={labelId} className="mb-1 block text-xs font-medium text-gray-700">{label}</span>
      <div role="group" aria-labelledby={labelId} className="flex overflow-hidden rounded-lg border border-edge">
        {options.map((option, i) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`ctl flex-1 px-3 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-edge' : ''}
              ${value === option.value ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-800 hover:bg-gray-50'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function taxesIncluded(budget: HousingBudget): string[] {
  const { takeHome } = budget
  return [
    'federal tax',
    'Social Security and Medicare',
    ...(budget.stateTaxIncluded && takeHome.state > 0 ? ['state tax'] : []),
    ...(takeHome.statePayroll > 0 ? ['California SDI'] : []),
    ...(takeHome.localTax ? [`${takeHome.localTax.name} tax`] : []),
  ]
}

/** One string, so the percent sign and the closing period stay attached to the figures around them. */
function takeHomeTip(budget: HousingBudget): string {
  const share = `${Math.round(budget.takeHome.effectiveRate * 100)}% of gross goes to ${taxesIncluded(budget).join(', ')}.`
  const stateHint = budget.stateTaxIncluded ? '' : ' Pick a state, set a work location or open a state to include state tax.'
  return `${share}${stateHint} Credits and itemized deductions are not modeled.`
}

export function TakeHomeCard({ budget }: { budget: HousingBudget | null }) {
  const [open, setOpen] = useState(false)
  if (!budget) {
    return (
      <div data-testid="take-home" className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
        Estimated take-home appears once you enter an income.
      </div>
    )
  }
  const { takeHome } = budget
  const payroll = takeHome.socialSecurity + takeHome.medicare + takeHome.additionalMedicare
  return (
    <div data-testid="take-home" className="rounded-xl border border-gray-200 bg-gray-50 p-3 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-1 text-sm font-medium text-gray-800">
          Est. take-home
          <InfoTip label="About the take-home estimate">{takeHomeTip(budget)}</InfoTip>
        </span>
        <span className="text-lg font-semibold text-gray-900">{formatCurrency(takeHome.takeHomeMonthly)}/mo</span>
      </div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="touch-target mt-1 inline-flex items-center gap-1 rounded text-xs font-medium text-blue-700 hover:text-blue-900"
      >
        {open ? 'Hide' : 'Show'} tax breakdown
        <Chevron direction={open ? 'up' : 'down'} />
      </button>
      {open && (
        <dl className="mt-1 space-y-0.5 text-xs text-gray-700">
          {([
            ['Federal income tax', `${formatCurrency(takeHome.federal)}/yr`],
            ['Social Security and Medicare', `${formatCurrency(payroll)}/yr`],
            ['State income tax', budget.stateTaxIncluded ? `${formatCurrency(takeHome.state)}/yr` : 'not included'],
            ...(takeHome.localTax ? [[`Local income tax (${takeHome.localTax.name})${takeHome.localTax.approximate ? ', estimate' : ''}`, `${takeHome.localTax.approximate ? 'about ' : ''}${formatCurrency(takeHome.localTax.annual)}/yr`] as const] : []),
            ...(takeHome.statePayroll > 0 ? [['California SDI (1.3%)', `${formatCurrency(takeHome.statePayroll)}/yr`] as const] : []),
          ] as const).map(([term, value]) => (
            <div key={term} className="flex justify-between">
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {!takeHome.localTax && budget.localTaxNote && <p data-testid="local-income-tax-note" className="mt-1 text-xs text-gray-700">{budget.localTaxNote}</p>}
    </div>
  )
}

export default function YouPanel(props: YouPanelProps) {
  const { userInputs: inputs, formInputs, autoTaxState, maxPrice, local, onInputsChange: onChange } = props
  const [advanced, setAdvanced] = useState(false)
  const isRent = inputs.tenure === 'rent'

  return (
    <div className="space-y-4">
      {props.onStartGuidedSetup && <GuidedSetupButton onClick={props.onStartGuidedSetup} />}
      <IncomeField value={inputs.annualIncome} onCommit={(annualIncome) => onChange({ annualIncome })} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
        <div>
          <label htmlFor="filing-status" className="mb-1 block text-xs font-medium text-gray-700">Filing status</label>
          <select id="filing-status" value={inputs.filingStatus} onChange={(e) => onChange({ filingStatus: e.target.value as FilingStatus })} className={FIELD_CLASS}>
            {FILING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="residence-state" className="mb-1 block text-xs font-medium text-gray-700">State of residence</label>
          <select
            id="residence-state"
            value={inputs.residenceState ?? ''}
            onChange={(e) => onChange({ residenceState: (e.target.value || null) as StateCode | null })}
            className={FIELD_CLASS}
            aria-describedby={autoTaxState ? 'auto-state-source' : undefined}
          >
            <option value="">{autoTaxState ? `Auto (${autoTaxState.state})` : 'Auto'}</option>
            {STATE_CODES.map((code) => <option key={code} value={code}>{stateName(code)}</option>)}
          </select>
        </div>
      </div>

      {autoTaxState && (
        <p id="auto-state-source" data-testid="auto-state-source" className="-mt-2 text-xs text-gray-700">
          State tax uses {describeTaxStateSource(autoTaxState)}.
        </p>
      )}

      {props.taxNote && <p data-testid="tax-note" className="text-xs text-gray-700">{props.taxNote}</p>}

      <Segmented
        label="Looking to"
        value={inputs.tenure}
        options={[{ value: 'buy', label: 'Buy' }, { value: 'rent', label: 'Rent' }]}
        onChange={(tenure) => onChange({ tenure })}
      />

      {!isRent && <LoanFields inputs={inputs} referencePrice={maxPrice} onChange={onChange} />}

      <MoneyField
        label="Current rent (optional)"
        value={inputs.currentRent}
        onCommit={(currentRent) => onChange({ currentRent })}
        placeholder="e.g. 1,800"
      />

      <NumberField
        label="Monthly debts (car, student loans, etc.)"
        value={inputs.monthlyDebts}
        onCommit={(monthlyDebts) => onChange({ monthlyDebts })}
        min={0} max={20000} step={50} fallback={0} prefix="$"
      />

      {props.commuteAvailable && (
        <>
          <WorkLocationField id="work-location" zip={props.workLocation?.zip ?? null} onCommit={props.onWorkZipSubmit} onClear={props.onWorkZipClear} context={{ state: inputs.residenceState, zip: props.currentZip }} />
          {props.workLocation && (
            <Controls
              minutes={props.commuteMinutes}
              maxMinutes={props.maxCommuteMinutes}
              onMinutesChange={props.onCommuteMinutes}
              rushHour={props.rushHour}
              rushHourState={props.rushHourState}
              onRushHourChange={props.onRushHour}
              loading={props.commuteLoading}
              message={props.commuteMessage}
              reachableCount={props.reachableCount}
            />
          )}
        </>
      )}
      {!props.commuteAvailable && props.commuteMessage && <p role="status" data-testid="commute-dropped" className="text-xs text-gray-700">{props.commuteMessage}</p>}

      <ZipField id="current-zip" label="My current ZIP" value={props.currentZip} onCommit={props.onCurrentZip} />

      <div>
        <button
          type="button"
          onClick={() => setAdvanced(!advanced)}
          aria-expanded={advanced}
          aria-controls="advanced-settings"
          className="touch-target inline-flex items-center gap-1 rounded text-sm font-medium text-blue-700 hover:text-blue-900"
        >
          {advanced ? 'Hide' : 'Show'} Advanced Settings
          <Chevron direction={advanced ? 'up' : 'down'} />
        </button>
        {advanced && (
          <div className="mt-2">
            <AdvancedFields inputs={inputs} effectiveInputs={formInputs} local={local} onChange={onChange} />
          </div>
        )}
      </div>
    </div>
  )
}
