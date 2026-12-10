import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { describeCommuteLookup, lookupCommuteTimes, type CommuteLookup } from '../../services/commute'
import { MAX_COMMUTE_MINUTES } from '../../services/commute'
import { estimatedTimes, lookupRushHour, maxDriveMinutes, type RushHourLookup } from '../../services/rushHour'
import { useRushHourEstimate } from '../../hooks/useRushHourEstimate'
import { standingLocalCosts } from './standingLocal'
import { computeStanding, markOnboardingDone } from '../../services/onboarding'
import type { AffordabilityInputs, TierEntry } from '../../types'
import { AVERAGE_HOUSEHOLD_INPUTS } from '../../services/averageHousehold'
import { HousingStep, IncomeStep, StandingStep, StartStep, WorkStep } from './steps'
import { useModalDialog } from './useModalDialog'

export { shouldShowOnboarding } from '../../services/onboarding'

export type OnboardingAction = 'map' | 'search' | 'compare'

export interface OnboardingResult {
  inputs: AffordabilityInputs
  /** Null when the visitor chose to show everywhere. */
  workZip: string | null
  commuteMinutes: number
  rushHour: boolean
}

export interface OnboardingProps {
  /** Starting values. The dialog keeps its own copy and reports every committed change through onApply. */
  inputs: AffordabilityInputs
  /** Every ZIP with housing data, named; scores the "where you stand" step. Empty while entriesLoading. */
  entries: readonly TierEntry[]
  /** True until the national figures the last step needs have loaded; that step shows a loading state meanwhile. */
  entriesLoading?: boolean
  /** Called once the visitor is past the income step, so the national data can load while they answer the rest. */
  onNeedEntries?: () => void
  /** Starting work ZIP, or null. */
  workZip: string | null
  /** Starting longest drive, in minutes. */
  commuteMinutes: number
  /** Starting choice of estimate: rush hour when true, off-peak when false. */
  rushHour?: boolean
  /** Called with just the fields that changed, as soon as each is committed, so the app behind can follow live. */
  onApply: (patch: Partial<AffordabilityInputs>) => void
  /** Called when the work ZIP or drive time changes; they are not affordability inputs. */
  onWorkChange?: (work: { zip: string | null; minutes: number; rushHour: boolean }) => void
  /** Called with the zero-based step each time it changes, so the app behind can show the same stage. */
  onStepChange?: (step: number, stepCount: number) => void
  /** Called once from the last step. The finished flag is already stored. */
  onFinish: (action: OnboardingAction, result: OnboardingResult) => void
  /** Called on Skip or Esc from any step. The finished flag is already stored. */
  onSkip: (result: OnboardingResult) => void
  /** Where the finished flag is stored; defaults to localStorage, and null disables storing. */
  storage?: Pick<Storage, 'setItem'> | null
  /** Replaceable so tests and previews need no network. */
  loadCommute?: (zip: string) => Promise<CommuteLookup>
  loadRushHour?: (zip: string) => Promise<RushHourLookup>
}

const STEPS = [
  { title: 'Your income' },
  { title: 'Rent or buy' },
  { title: 'Where do you work?' },
  { title: 'Where you stand' },
] as const

const START_TITLE = 'How do you want to start?'

const BUTTON = 'inline-flex min-h-10 items-center justify-center rounded-lg px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11'
const PRIMARY = `${BUTTON} bg-blue-600 text-on-accent hover:bg-accent-hover active:bg-accent-active`
const SECONDARY = `${BUTTON} border border-edge bg-white text-gray-800 hover:bg-gray-50`
const LINK_BUTTON = `${BUTTON} !px-2 text-blue-700 hover:bg-blue-50`

function defaultStorage(): Pick<Storage, 'setItem'> | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export default function Onboarding({
  inputs: initialInputs,
  entries,
  entriesLoading = false,
  onNeedEntries,
  workZip: initialWorkZip,
  commuteMinutes: initialMinutes,
  rushHour: initialRushHour = true,
  onApply,
  onWorkChange,
  onStepChange,
  onFinish,
  onSkip,
  storage,
  loadCommute = lookupCommuteTimes,
  loadRushHour = lookupRushHour,
}: OnboardingProps) {
  const [step, setStep] = useState(0)
  const [inputs, setInputs] = useState(initialInputs)
  const [workZip, setWorkZip] = useState(initialWorkZip)
  const [minutes, setMinutes] = useState(initialMinutes)
  const [rushHour, setRushHour] = useState(initialRushHour)
  const [lookup, setLookup] = useState<{ zip: string; result: CommuteLookup } | null>(null)
  const [incomeMissing, setIncomeMissing] = useState(false)
  const [stateSkipped, setStateSkipped] = useState(false)
  const [stateMissing, setStateMissing] = useState(false)
  // Someone coming back to adjust numbers they already entered goes straight to them instead of being asked how to start.
  const offersStart = useRef(initialInputs.annualIncome === null).current
  const [started, setStarted] = useState(!offersStart)
  const [startedFromAverage, setStartedFromAverage] = useState(false)
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const headingId = useId()

  // The app can change the rate while the dialog is open (the weekly average arriving), and the dialog keeps its own copy.
  useEffect(() => {
    setInputs((current) => (current.interestRate === initialInputs.interestRate ? current : { ...current, interestRate: initialInputs.interestRate }))
  }, [initialInputs.interestRate])

  const result = (): OnboardingResult => ({ inputs, workZip, commuteMinutes: driveMinutes, rushHour })
  const close = (finish: () => void) => {
    markOnboardingDone(storage === undefined ? defaultStorage() : storage)
    finish()
  }
  const skip = () => close(() => onSkip(result()))
  const { onKeyDown } = useModalDialog(dialogRef, overlayRef, skip)

  function patch(change: Partial<AffordabilityInputs>) {
    setInputs((current) => ({ ...current, ...change }))
    if ('annualIncome' in change && change.annualIncome) setIncomeMissing(false)
    if ('residenceState' in change && change.residenceState) setStateMissing(false)
    onApply(change)
  }

  useEffect(() => {
    if (!workZip) return
    let cancelled = false
    void loadCommute(workZip).then((found) => {
      if (!cancelled) setLookup({ zip: workZip, result: found })
    })
    return () => {
      cancelled = true
    }
  }, [workZip, loadCommute])

  useEffect(() => {
    const first = bodyRef.current?.querySelector<HTMLElement>('[data-autofocus], input:not([type=range]), select')
    ;(step === STEPS.length - 1 || !first ? headingRef.current : first)?.focus()
  }, [step, started])

  function startWithOwnNumbers() {
    if (startedFromAverage) {
      setStartedFromAverage(false)
      setStateSkipped(false)
      patch({ annualIncome: null })
    }
    setStarted(true)
  }

  function startWithAverage() {
    setStartedFromAverage(true)
    setStateSkipped(true)
    setStateMissing(false)
    patch(AVERAGE_HOUSEHOLD_INPUTS)
    setStarted(true)
  }

  const commute = workZip && lookup?.zip === workZip ? lookup.result : null
  const loadingCommute = workZip !== null && commute === null
  const rush = useRushHourEstimate(workZip, loadRushHour)
  const routeTimes = commute?.status === 'ready' ? commute.times : null
  const rushApplied = rushHour && rush.status === 'ready'
  const rushPending = rushHour && rush.status === 'loading'
  const areaIndex = rush.status === 'ready' ? rush.estimate.tti : null
  const driveCap = rushPending || rush.status === 'off' ? MAX_COMMUTE_MINUTES : maxDriveMinutes(rushApplied, areaIndex)
  const driveMinutes = Math.min(minutes, driveCap)
  const commuteTimes = useMemo(
    () => (routeTimes && !rushPending ? estimatedTimes(routeTimes, rushApplied, areaIndex) : null),
    [routeTimes, rushPending, rushApplied, areaIndex],
  )
  useEffect(() => {
    onStepChange?.(step, STEPS.length)
  }, [step, onStepChange])
  useEffect(() => {
    if (step >= 1) onNeedEntries?.()
  }, [step, onNeedEntries])

  const standing = useMemo(
    () => {
      if (step !== STEPS.length - 1 || entriesLoading) return null
      const local = standingLocalCosts(inputs, entries, workZip)
      return computeStanding(inputs, entries, { commuteTimes, maxMinutes: driveMinutes, local, workZip })
    },
    [step, inputs, entries, entriesLoading, commuteTimes, driveMinutes, workZip],
  )

  function changeWork(zip: string | null, nextMinutes = minutes, nextRushHour = rushHour) {
    setWorkZip(zip)
    setMinutes(nextMinutes)
    setRushHour(nextRushHour)
    onWorkChange?.({ zip, minutes: nextMinutes, rushHour: nextRushHour })
  }

  function next() {
    if (step === 0 && !inputs.annualIncome) {
      setIncomeMissing(true)
      bodyRef.current?.querySelector<HTMLElement>('input')?.focus()
      return
    }
    if (step === 0 && !inputs.residenceState && !stateSkipped) {
      setStateMissing(true)
      bodyRef.current?.querySelector<HTMLElement>('[id$="-state"]')?.focus()
      return
    }
    setStep(step + 1)
  }

  const lastStep = step === STEPS.length - 1
  // Still focusable so pressing it explains what is missing, but it reads as unavailable until income and a state choice exist.
  const continueBlocked = step === 0 && (!inputs.annualIncome || (!inputs.residenceState && !stateSkipped))
  const progress = `Step ${step + 1} of ${STEPS.length}`
  const commuteNote = workZip && commute && commute.status !== 'ready' ? describeCommuteLookup(commute, workZip) : null

  const dialog = (
    <div ref={overlayRef} className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="flex h-dvh w-full max-w-xl flex-col overflow-hidden border border-gray-200 bg-white text-gray-900 shadow-2xl sm:h-[40rem] sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            {started && <p className="text-xs font-medium text-gray-700">{progress}</p>}
            {started && (
              <div aria-hidden="true" className="mt-1 flex gap-1">
                {STEPS.map((s, i) => <span key={s.title} className={`h-1 w-8 rounded-full ${i <= step ? 'bg-blue-600' : 'bg-gray-200'}`} />)}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {started && step > 0 && <button type="button" onClick={() => setStep(step - 1)} className={LINK_BUTTON}>Back</button>}
            {started && step === 0 && offersStart && <button type="button" onClick={() => setStarted(false)} className={LINK_BUTTON}>Back</button>}
            <button type="button" onClick={skip} className={`${SECONDARY} !min-h-9 pointer-coarse:!min-h-11`}>Skip</button>
          </div>
        </header>
        <p role="status" className="sr-only">{started ? `${progress}: ${STEPS[step].title}` : START_TITLE}</p>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="mb-4 text-xl font-semibold text-gray-900 focus:outline-none">{started ? STEPS[step].title : START_TITLE}</h2>
          {!started && <StartStep onOwn={startWithOwnNumbers} onAverage={startWithAverage} />}
          {started && step === 0 && <IncomeStep
              startedFromAverage={startedFromAverage}
              inputs={inputs}
              onPatch={patch}
              incomeMissing={incomeMissing}
              stateSkipped={stateSkipped}
              stateMissing={stateMissing}
              onStateSkipped={(skipped) => { setStateSkipped(skipped); if (skipped) setStateMissing(false) }}
            />}
          {started && step === 1 && <HousingStep inputs={inputs} onPatch={patch} />}
          {started && step === 2 && (
            <WorkStep
              workZip={workZip}
              state={inputs.residenceState}
              minutes={driveMinutes}
              maxMinutes={driveCap}
              onZip={(zip) => changeWork(zip)}
              onMinutes={(m) => changeWork(workZip, m)}
              rushHour={rushHour}
              onRushHour={(value) => changeWork(workZip, minutes, value)}
              status={commuteNote ? <p role="status" className="text-xs text-gray-700">{commuteNote}</p> : null}
            />
          )}
          {started && lastStep && <StandingStep standing={standing} inputs={inputs} workZip={workZip} minutes={driveMinutes} rushHour={rushApplied} loading={loadingCommute || rushPending} dataLoading={entriesLoading} note={commuteNote} />}
          {started && lastStep && (
            <div className="mt-3 flex flex-wrap gap-x-2">
              <button type="button" onClick={() => close(() => onFinish('search', result()))} className={LINK_BUTTON}>Search homes</button>
              <button type="button" onClick={() => close(() => onFinish('compare', result()))} className={LINK_BUTTON}>Compare areas</button>
            </div>
          )}
        </div>

        {started && <footer className="grid grid-cols-1 gap-2 border-t border-gray-200 px-4 py-3 sm:flex sm:flex-row-reverse sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
          {!lastStep && <button type="button" onClick={next} aria-disabled={continueBlocked} className={`${PRIMARY} aria-disabled:opacity-60`}>Continue</button>}
          {lastStep && <button type="button" onClick={() => close(() => onFinish('map', result()))} className={PRIMARY}>See the map</button>}
          {step === 2 && (
            <button type="button" onClick={() => { changeWork(null); setStep(3) }} className={SECONDARY}>Skip, show everywhere</button>
          )}
        </footer>}
      </div>
    </div>
  )

  // Server rendering has no body to portal into; mount this component on the client only.
  return typeof document === 'undefined' ? null : createPortal(dialog, document.body)
}
