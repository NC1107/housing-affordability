import { useId, useState, type ReactNode } from 'react'
import { formatMoneyLive } from '../../utils/liveMoney'
import { useCommittedInput } from '../../hooks/useCommittedInput'
import { describeDebtImpact, getHousingBudget } from '../../services/budget'
import { MAX_COMMUTE_MINUTES, MIN_COMMUTE_MINUTES, COMMUTE_STEP } from '../../services/commute'
import { ROUTE_DATA_MINUTES, RUSH_HOUR_DISCLAIMER } from '../../services/rushHour'
import DriveTimeChoice from '../DriveTimeChoice'
import { STATE_CODES, type FilingStatus, type StateCode } from '../../services/tax'
import type { Standing } from '../../services/onboarding'
import type { AffordabilityInputs, Tenure } from '../../types'
import { DEFAULT_AFFORDABILITY } from '../../services/defaults'
import { AVERAGE_HOUSEHOLD } from '../../services/averageHousehold'
import { formatCurrency } from '../../utils/format'
import { stateName } from '../../utils/stateNames'
import InfoTip from '../InfoTip'
import WorkLocationField from '../WorkLocationField'
import Chevron from '../Chevron'
import DownPaymentField from '../form/DownPaymentField'
import LoanTermChoice from '../form/LoanTermChoice'
import MortgageRateField from '../form/MortgageRateField'
import { AffixInput, FIELD_CLASS, MoneyField, formatGrouped } from '../form/fields'
import { parseIncome } from '../../utils/parseMoney'
import TierBar from './TierBar'

/** Keeps touch targets at 44px and inputs at 16px on phones, which also stops iOS from zooming on focus. */
export const FIELDS_CLASS = 'grid gap-4 pointer-coarse:[&_input:not([type=range])]:min-h-11 pointer-coarse:[&_select]:min-h-11 max-sm:[&_input]:text-base max-sm:[&_select]:text-base'

const FILING_OPTIONS: { value: FilingStatus; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'married_joint', label: 'Married filing jointly' },
  { value: 'head_of_household', label: 'Head of household' },
]

type Patch = (patch: Partial<AffordabilityInputs>) => void

const START_CARD = 'flex min-h-11 w-full flex-col gap-1 rounded-xl border border-edge bg-white p-4 text-left hover:border-blue-600 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600'

interface StartStepProps {
  onOwn: () => void
  onAverage: () => void
}

/** The first screen: enter your own numbers, or look around with the average American household first. */
export function StartStep({ onOwn, onAverage }: StartStepProps) {
  return (
    <div className="grid gap-3">
      <button type="button" data-autofocus onClick={onOwn} className={START_CARD}>
        <span className="text-base font-semibold text-gray-900">Use your own numbers</span>
        <span className="text-sm text-gray-700">Enter your income and state. It takes about a minute.</span>
      </button>
      <button type="button" onClick={onAverage} className={START_CARD}>
        <span className="text-base font-semibold text-gray-900">Start with an average American household</span>
        <span className="text-sm text-gray-700">
          Begins at the median household income of {formatCurrency(AVERAGE_HOUSEHOLD.medianIncome)}. You can change any number.
        </span>
      </button>
      <p className="text-xs text-gray-700" data-testid="average-source">Median income source: {AVERAGE_HOUSEHOLD.sourceLabel}.</p>
    </div>
  )
}

interface IncomeStepProps {
  inputs: AffordabilityInputs
  onPatch: Patch
  incomeMissing: boolean
  /** True when the visitor chose to skip state tax, which is the only way to leave the state empty. */
  stateSkipped: boolean
  stateMissing: boolean
  onStateSkipped: (skipped: boolean) => void
  /** True while the income is still the average household's, which the first screen offered as a starting point. */
  startedFromAverage?: boolean
}

const SKIP_STATE = 'skip'

export function IncomeStep({ inputs, onPatch, incomeMissing, stateSkipped, stateMissing, onStateSkipped, startedFromAverage = false }: IncomeStepProps) {
  const id = useId()
  const { error, inputProps } = useCommittedInput({
    value: inputs.annualIncome,
    parse: (text) => parseIncome(text, inputs.annualIncome),
    format: formatGrouped,
    onCommit: (annualIncome) => onPatch({ annualIncome }),
    delayMs: 250,
    liveFormat: formatMoneyLive,
  })
  const budget = getHousingBudget(inputs)
  const message = error ?? (incomeMissing ? 'Enter your income to continue.' : null)

  return (
    <div className={FIELDS_CLASS}>
      {startedFromAverage && inputs.annualIncome === AVERAGE_HOUSEHOLD.medianIncome && (
        <p data-testid="average-note" className="text-xs text-gray-700">
          Starting from the average American household: median household income, {AVERAGE_HOUSEHOLD.sourceLabel}. Change anything below.
        </p>
      )}
      <div>
        <label htmlFor={`${id}-income`} className="mb-1 block text-sm font-medium text-gray-700">Annual income (before tax)</label>
        <AffixInput prefix="$">
          <input
            id={`${id}-income`}
            data-autofocus
            type="text"
            inputMode="numeric"
            placeholder="e.g. 100,000"
            aria-describedby={message ? `${id}-msg` : undefined}
            {...inputProps}
            aria-invalid={error !== null || incomeMissing}
            className={`${FIELD_CLASS} pl-7 ${message ? 'border-red-500' : ''}`}
          />
        </AffixInput>
        {message && <p id={`${id}-msg`} role="alert" className="mt-1 text-xs text-red-700">{message}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-filing`} className="mb-1 block text-sm font-medium text-gray-700">Filing status</label>
          <select id={`${id}-filing`} value={inputs.filingStatus} onChange={(e) => onPatch({ filingStatus: e.target.value as FilingStatus })} className={FIELD_CLASS}>
            {FILING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-state`} className="mb-1 block text-sm font-medium text-gray-700">State</label>
          <select
            id={`${id}-state`}
            value={stateSkipped ? SKIP_STATE : inputs.residenceState ?? ''}
            aria-invalid={stateMissing}
            aria-describedby={stateMissing ? `${id}-state-msg` : !inputs.residenceState && !stateSkipped ? `${id}-state-hint` : undefined}
            onChange={(e) => {
              const skipped = e.target.value === SKIP_STATE
              onStateSkipped(skipped)
              onPatch({ residenceState: skipped || !e.target.value ? null : (e.target.value as StateCode) })
            }}
            className={`${FIELD_CLASS} ${stateMissing ? 'border-red-500' : ''}`}
          >
            <option value="">Choose your state</option>
            <option value={SKIP_STATE}>Not sure: federal and payroll tax only</option>
            {STATE_CODES.map((code) => <option key={code} value={code}>{stateName(code)}</option>)}
          </select>
          {stateMissing
            ? <p id={`${id}-state-msg`} role="alert" className="mt-1 text-xs text-red-700">Choose your state so state income tax is included, or pick Not sure.</p>
            : !inputs.residenceState && !stateSkipped && <p id={`${id}-state-hint`} className="mt-1 text-xs text-gray-700">Choose your state, or Not sure, to continue.</p>}
        </div>
      </div>
      <div aria-live="polite" className="rounded-lg border border-blue-300 bg-blue-50 p-3">
        <div className="flex items-center gap-1 text-sm text-gray-700">
          Estimated take-home <InfoTip term="take-home" />
        </div>
        <div className="text-2xl font-semibold text-gray-900" data-testid="take-home-live">
          {budget ? `${formatCurrency(budget.takeHome.takeHomeMonthly)} / month` : <><span aria-hidden="true">-</span><span className="sr-only">Not calculated yet</span></>}
        </div>
        {budget && <div className="text-xs text-gray-700">{budget.stateTaxIncluded ? 'After federal, state and payroll tax' : 'After federal and payroll tax only, state tax skipped'}</div>}
      </div>
    </div>
  )
}

interface HousingStepProps {
  inputs: AffordabilityInputs
  onPatch: Patch
}

function TenureChoice({ value, current, label, onPick }: { value: Tenure; current: Tenure; label: string; onPick: (t: Tenure) => void }) {
  return (
    <label className="relative flex-1">
      <input type="radio" name="onboarding-tenure" value={value} checked={current === value} onChange={() => onPick(value)} data-autofocus={current === value ? '' : undefined} className="peer sr-only" />
      <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-edge bg-white px-3 text-sm font-medium text-gray-800 peer-checked:border-blue-600 peer-checked:bg-blue-600 peer-checked:text-on-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600">
        {label}
      </span>
    </label>
  )
}

export function HousingStep({ inputs, onPatch }: HousingStepProps) {
  const id = useId()
  const buying = inputs.tenure === 'buy'
  // Open from the start when either value is already off its default, so a returning visitor sees what is set.
  const [moreOpen, setMoreOpen] = useState(inputs.hoaMonthly > 0 || inputs.loanTermYears !== DEFAULT_AFFORDABILITY.loanTermYears)
  const debtNote = inputs.monthlyDebts > 0 ? describeDebtImpact(inputs) : null
  return (
    <div className={FIELDS_CLASS}>
      <fieldset>
        <legend className="mb-1 block text-sm font-medium text-gray-700">I am looking to</legend>
        <div className="flex gap-2">
          <TenureChoice value="buy" current={inputs.tenure} label="Buy a home" onPick={(tenure) => onPatch({ tenure })} />
          <TenureChoice value="rent" current={inputs.tenure} label="Rent" onPick={(tenure) => onPatch({ tenure })} />
        </div>
      </fieldset>
      {buying && (
        <>
          <DownPaymentField inputs={inputs} onChange={onPatch} />
          <MortgageRateField rate={inputs.interestRate} termYears={inputs.loanTermYears} onChange={(interestRate) => onPatch({ interestRate })} />
        </>
      )}
      {buying && (
        <div>
          <button
            type="button"
            onClick={() => setMoreOpen(!moreOpen)}
            aria-expanded={moreOpen}
            aria-controls={`${id}-more`}
            className="touch-target inline-flex items-center gap-1 rounded text-sm font-medium text-blue-700 hover:text-blue-900"
          >
            More options
            <Chevron direction={moreOpen ? 'up' : 'down'} />
          </button>
          {moreOpen && (
            <div id={`${id}-more`} className="mt-2 grid gap-4 rounded-lg border border-gray-200 p-3">
              <LoanTermChoice value={inputs.loanTermYears} onChange={(loanTermYears) => onPatch({ loanTermYears })} />
              <MoneyField
                label="Monthly HOA dues"
                value={inputs.hoaMonthly > 0 ? inputs.hoaMonthly : null}
                onCommit={(hoa) => onPatch({ hoaMonthly: hoa ?? 0 })}
                placeholder="0"
                hint="Condos and some neighborhoods. Leave empty if none."
                info={<InfoTip term="hoa" />}
              />
            </div>
          )}
        </div>
      )}
      <fieldset className="grid gap-4 rounded-lg border border-gray-200 p-3">
        <legend className="px-1 text-xs font-medium text-gray-700">Optional</legend>
        <div>
          <MoneyField label="Monthly debt payments (car, loans, cards)" value={inputs.monthlyDebts > 0 ? inputs.monthlyDebts : null} onCommit={(debts) => onPatch({ monthlyDebts: debts ?? 0 })} placeholder="0" />
          {debtNote && <p className="mt-1 text-xs text-gray-700">{debtNote.changesResult ? 'Your debts lower the lender maximum.' : 'Your debts do not change the lender maximum.'} <InfoTip label="About your debts">{debtNote.reason}</InfoTip></p>}
        </div>
        <MoneyField label="Rent you pay now" value={inputs.currentRent} onCommit={(currentRent) => onPatch({ currentRent })} placeholder="e.g. 1,800" />
      </fieldset>
    </div>
  )
}

interface WorkStepProps {
  workZip: string | null
  /** The visitor's state, so a name shared by several places lists theirs first. */
  state: string | null
  minutes: number
  maxMinutes: number
  onZip: (zip: string | null) => void
  onMinutes: (minutes: number) => void
  rushHour: boolean
  onRushHour: (value: boolean) => void
  status: ReactNode
}

export function WorkStep({ workZip, state, minutes, maxMinutes, onZip, onMinutes, rushHour, onRushHour, status }: WorkStepProps) {
  const id = useId()
  return (
    <div className={FIELDS_CLASS}>
      <WorkLocationField id={`${id}-work`} zip={workZip} onCommit={onZip} onClear={() => onZip(null)} context={{ state, zip: null }} hint="We keep only the ZIPs within your drive." />
      <div>
        <div className="mb-1 flex items-center justify-between text-sm font-medium text-gray-700">
          <label htmlFor={`${id}-minutes`}>Longest drive</label>
          <output htmlFor={`${id}-minutes`} className="font-semibold text-gray-900">{minutes} min</output>
        </div>
        <input
          id={`${id}-minutes`}
          type="range"
          min={MIN_COMMUTE_MINUTES}
          max={maxMinutes}
          step={COMMUTE_STEP}
          value={minutes}
          disabled={!workZip}
          aria-valuetext={`${minutes} minutes`}
          onChange={(e) => onMinutes(Number(e.target.value))}
          className="range-input h-6 w-full disabled:cursor-not-allowed pointer-coarse:h-11"
        />
        <div className="mt-2 flex items-center gap-1">
          <DriveTimeChoice rushHour={rushHour} onChange={onRushHour} disabled={!workZip} testId="onboarding-drive-time-choice" />
          <InfoTip term="rush-hour-estimate" label="About the off-peak and rush hour estimates">{RUSH_HOUR_DISCLAIMER}</InfoTip>
        </div>
        {maxMinutes < MAX_COMMUTE_MINUTES && (
          <p className="mt-1 text-xs text-gray-700">Tops out at {maxMinutes} min here: our route data stops at {ROUTE_DATA_MINUTES} route minutes.</p>
        )}
      </div>
      {status}
    </div>
  )
}

function Row({ label, tip, note, children }: { label: string; tip?: ReactNode; note?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-200 p-3">
      <dt className="flex min-h-6 items-center gap-1 text-xs text-gray-700"><span>{label}</span>{tip}</dt>
      <dd className="text-lg font-semibold text-gray-900">{children}</dd>
      {note && <dd className="text-xs text-gray-700">{note}</dd>}
    </div>
  )
}

/** What the figure needs, and how it stands against the cash the visitor said they have. */
function cashNote(needed: number, comfortable: number, inputs: AffordabilityInputs): string {
  const basis = `At the comfortable price of ${formatCurrency(comfortable)}: ${inputs.assumedDownPct}% down plus closing.`
  const held = inputs.cashForDownPayment
  if (held === null || held <= 0) return basis
  const gap = Math.round(needed - held)
  if (gap > 0) return `${basis} ${formatCurrency(gap)} more than your ${formatCurrency(held)}.`
  return `${basis} Your ${formatCurrency(held)} covers it.`
}

interface StandingStepProps {
  standing: Standing | null
  inputs: AffordabilityInputs
  workZip: string | null
  minutes: number
  /** Drive times are rush hour estimates, not off-peak ones. */
  rushHour?: boolean
  loading: boolean
  /** The national figures are still downloading, so no number can be shown yet. */
  dataLoading?: boolean
  note: string | null
}

export function StandingStep({ standing, inputs, workZip, minutes, rushHour = false, loading, dataLoading = false, note }: StandingStepProps) {
  if (dataLoading) return <p role="status" aria-busy="true" className="text-sm text-gray-700">Loading ZIP data...</p>
  if (!standing) return <p className="text-sm text-gray-700">Enter your income to see where you stand.</p>
  const renting = standing.tenure === 'rent'
  const money = (value: number) => (renting ? `${formatCurrency(value)} / month` : formatCurrency(value))
  const debtNote = inputs.monthlyDebts > 0 ? describeDebtImpact(inputs)?.reason : null
  const scope = standing.scopedToCommute ? `within ${minutes} minutes of ${workZip}${rushHour ? ' at rush hour' : ' off-peak'}` : 'everywhere'

  return (
    <div className="grid gap-4" aria-busy={loading}>
      <dl className="grid grid-cols-2 gap-2">
        <Row label="Take-home" tip={<InfoTip term="take-home" />}>{formatCurrency(standing.takeHomeMonthly)}</Row>
        <Row label={renting ? 'Comfortable rent' : 'Comfortable price'} tip={<InfoTip term="comfortable-price" />}>{money(standing.comfortable)}</Row>
        <Row label={renting ? 'Lender max rent' : 'Lender max'} tip={debtNote ? <InfoTip label="About the lender max">{debtNote}</InfoTip> : <InfoTip term="lender-max" />}>{money(standing.lenderMax)}</Row>
        {standing.cashNeeded !== null && (
          <Row label="Cash needed" note={cashNote(standing.cashNeeded, standing.comfortable, inputs)} tip={<InfoTip term="closing-costs" />}>{formatCurrency(standing.cashNeeded)}</Row>
        )}
      </dl>

      {standing.workZipTaxState && (
        <p className="text-xs text-gray-700" data-testid="work-zip-tax-note">
          Take-home includes {stateName(standing.workZipTaxState)} income tax, taken from your work ZIP because no state was chosen.
        </p>
      )}

      {standing.localTaxNote && (
        <p className="text-xs text-gray-700" data-testid="local-tax-note">
          Take-home may be optimistic. {standing.localTaxNote}
        </p>
      )}

      <section aria-labelledby="onb-bar-title">
        <h3 id="onb-bar-title" className="mb-2 text-sm font-semibold text-gray-900">ZIPs {scope}</h3>
        {loading ? (
          <p role="status" className="text-sm text-gray-700">Finding ZIPs near your work.</p>
        ) : standing.shares ? (
          <TierBar shares={standing.shares} counts={standing.counts} />
        ) : (
          <p role="status" className="text-sm text-gray-700">ZIP data is still loading. You can continue to the map.</p>
        )}
        {standing.counts.thin > 0 && !loading && (
          <p className="mt-2 text-xs text-gray-700" data-testid="thin-data-note">
            Not counted: {standing.counts.thin.toLocaleString('en-US')} {standing.counts.thin === 1 ? 'ZIP' : 'ZIPs'} with thin data, {standing.counts.thinFit.toLocaleString('en-US')} of which would fit.
          </p>
        )}
        {note && <p className="mt-2 text-xs text-gray-700">{note}</p>}
      </section>

      {!loading && standing.areas.length > 0 && (
        <section aria-labelledby="onb-areas-title">
          <h3 id="onb-areas-title" className="mb-1 text-sm font-semibold text-gray-900">
            {standing.areasBasis === 'commute'
              ? 'Closest affordable areas to work'
              : `Most home within your comfortable budget${standing.areasState ? ` in ${stateName(standing.areasState)}` : ''}`}
          </h3>
          <ol className="grid gap-1 text-sm text-gray-900">
            {standing.areas.map((area) => (
              <li key={area.zip} className="flex justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2">
                <span>{area.name === area.zip ? `ZIP ${area.zip}` : `${area.name}, ${area.state}`}{area.name !== area.zip && <span className="text-gray-700"> {area.zip}</span>}</span>
                <span className="shrink-0 text-gray-700">
                  {money(area.value)}{area.driveMinutes !== null && `, about ${area.driveMinutes} min`}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {!loading && standing.whatChanges && (
        <p className="rounded-lg border border-blue-300 bg-blue-50 p-3 text-sm font-medium text-gray-900" data-testid="what-changes">
          {standing.whatChanges.text}
        </p>
      )}
    </div>
  )
}
