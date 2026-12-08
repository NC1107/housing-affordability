import { STATE_CODES, type StateCode } from './tax'

export type TaxStateSource = 'chosen' | 'current-zip' | 'viewing' | 'work-zip'

/** Narrows a free-form two-letter code from the data to a state the tax tables cover. */
export function toStateCode(code: string | null | undefined): StateCode | null {
  return (STATE_CODES as readonly string[]).includes(code ?? '') ? (code as StateCode) : null
}

export interface TaxStateChoice {
  state: StateCode
  source: TaxStateSource
}

export interface TaxStateInputs {
  /** State picked in the form; wins over everything. */
  chosen: StateCode | null
  /** State of the ZIP the user pinned as where they live. */
  currentZipState: StateCode | null
  /** State open on the map because the user picked it, not because of the work ZIP. */
  viewedState: StateCode | null
  workZipState: StateCode | null
}

/**
 * The state whose income tax applies. Where someone lives decides it, so a pinned current ZIP beats a
 * state they happen to be browsing, and the work ZIP is the last resort so a commuter still gets a state tax.
 */
export function resolveTaxState(inputs: TaxStateInputs): TaxStateChoice | null {
  if (inputs.chosen) return { state: inputs.chosen, source: 'chosen' }
  if (inputs.currentZipState) return { state: inputs.currentZipState, source: 'current-zip' }
  if (inputs.viewedState) return { state: inputs.viewedState, source: 'viewing' }
  if (inputs.workZipState) return { state: inputs.workZipState, source: 'work-zip' }
  return null
}

const SOURCE_LABEL: Record<TaxStateSource, string> = {
  chosen: 'your choice',
  'current-zip': 'your current ZIP',
  viewing: 'the state you are viewing',
  'work-zip': 'your work ZIP',
}

export function describeTaxStateSource(choice: TaxStateChoice): string {
  return `${choice.state} from ${SOURCE_LABEL[choice.source]}`
}
