import type { ReactNode } from 'react'
import type { OnboardingProps } from './onboarding/Onboarding'

/** What the tool hands the onboarding dialog; storage and commute loading stay the dialog's own business. */
export type OnboardingHostProps = Omit<OnboardingProps, 'storage' | 'loadCommute'>

/**
 * Mount point for the onboarding dialog. The tool renders whatever this returns beside the layout and passes
 * the live inputs, so the dialog stays a standalone component that knows nothing about the tool's state.
 */
export type OnboardingSlot = (props: OnboardingHostProps) => ReactNode

export interface AppProps {
  onboarding?: OnboardingSlot
}
