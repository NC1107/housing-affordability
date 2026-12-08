import type { ReactNode } from 'react'
import type { AffordabilityInputs } from '../types'

/** A plain summary of the area in view, so the onboarding dialog can show where the visitor stands. */
export interface OnboardingScope {
  hasIncome: boolean
  /** "nationwide", "in Maryland" or "within a 45 min drive". */
  scope: string
  withData: number
  affordable: number
  stretch: number
  /** Comfortable price when buying, comfortable monthly rent when renting. */
  comfortable: number | null
  lenderMax: number | null
  takeHomeMonthly: number | null
}

export interface OnboardingHostProps {
  inputs: AffordabilityInputs
  /** Applies a partial change to the visitor's inputs, exactly like editing the You column. */
  onChange: (patch: Partial<AffordabilityInputs>) => void
  onFinish: () => void
  onSkip: () => void
  scope: OnboardingScope
}

/**
 * Mount point for the onboarding dialog. The tool renders whatever this returns beside the layout and passes
 * the live inputs, so the dialog stays a standalone component that knows nothing about the tool's state.
 */
export type OnboardingSlot = (props: OnboardingHostProps) => ReactNode

export interface AppProps {
  onboarding?: OnboardingSlot
}
