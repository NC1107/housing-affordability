import type { AffordabilityInputs, WorkLocation } from '../types'
import AffordabilityForm from './AffordabilityForm'
import CollapsibleSection from './CollapsibleSection'
import Controls from './Controls'
import CopyLinkButton from './CopyLinkButton'
import IncomeField from './form/IncomeField'
import SearchBar from './SearchBar'
import type { LocalCosts } from '../services/localCosts'
import ZipField from './ZipField'

interface InputsPanelProps {
  userInputs: AffordabilityInputs
  formInputs: AffordabilityInputs
  autoStateSource: string | null
  maxPrice: number | null
  budgetSummary: string | null
  onInputsChange: (patch: Partial<AffordabilityInputs>) => void
  searching: boolean
  onSearch: () => void
  workLocation: WorkLocation | null
  onWorkZipSubmit: (zip: string) => Promise<string | null>
  onWorkZipClear: () => void
  commuteMinutes: number
  onCommuteMinutes: (minutes: number) => void
  commuteLoading: boolean
  commuteMessage: string | null
  reachableCount: number | null
  getShare: () => { url: string; summary: string }
  local: LocalCosts
  /** False when the commute data set is not deployed, which hides the work ZIP and drive time inputs. */
  commuteAvailable: boolean
  currentZip: string | null
  onCurrentZip: (zip: string | null) => void
}

export default function InputsPanel({
  userInputs,
  formInputs,
  autoStateSource,
  maxPrice,
  budgetSummary,
  onInputsChange,
  searching,
  onSearch,
  workLocation,
  onWorkZipSubmit,
  onWorkZipClear,
  commuteMinutes,
  onCommuteMinutes,
  commuteLoading,
  commuteMessage,
  reachableCount,
  getShare,
  local,
  commuteAvailable,
  currentZip,
  onCurrentZip,
}: InputsPanelProps) {
  const hasIncome = userInputs.annualIncome !== null && userInputs.annualIncome > 0

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <IncomeField value={userInputs.annualIncome} onCommit={(annualIncome) => onInputsChange({ annualIncome })} />
        <button
          type="button"
          onClick={onSearch}
          disabled={searching || !hasIncome}
          className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover active:bg-accent-active disabled:cursor-not-allowed disabled:opacity-50"
        >
          Search by Income
        </button>
      </div>

      {commuteAvailable && (
        <SearchBar
          workLocation={workLocation}
          onWorkZipSubmit={onWorkZipSubmit}
          onWorkZipClear={onWorkZipClear}
        />
      )}

      <ZipField
        id="current-zip"
        label="My current ZIP"
        hint="Optional. Pinned as a comparison row in the ZIP list and table."
        value={currentZip}
        onCommit={onCurrentZip}
      />

      {commuteAvailable && workLocation && (
        <CollapsibleSection title="Commute Filter" summary={<span>{commuteMinutes} min drive from {workLocation.zip}</span>}>
          <Controls
            minutes={commuteMinutes}
            onMinutesChange={onCommuteMinutes}
            loading={commuteLoading}
            message={commuteMessage}
            reachableCount={reachableCount}
          />
        </CollapsibleSection>
      )}

      <hr className="border-gray-200" />
      <CollapsibleSection
        title="Affordability"
        summary={budgetSummary ? <span>{budgetSummary}</span> : undefined}
      >
        <AffordabilityForm
          inputs={userInputs}
          effectiveInputs={formInputs}
          autoStateSource={autoStateSource}
          maxPrice={maxPrice}
          local={local}
          onChange={onInputsChange}
        />
      </CollapsibleSection>

      <CopyLinkButton getShare={getShare} />
    </div>
  )
}
