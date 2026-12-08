import type { ReactNode } from 'react'
import { getGlossaryEntry } from '../data/glossary'
import TipBubble from './TipBubble'
import { useTip } from './useTip'

interface InfoTipProps {
  /** Glossary entry id. Supplies the label, text, formula and the link to /glossary. */
  term?: string
  /** Custom text for tips that are not glossary terms. */
  children?: ReactNode
  /** Accessible name for custom tips, for example "About the drive time". */
  label?: string
}

/**
 * A circled "i" button. The 24px button holds a 16px glyph, and a pseudo-element grows the touch target to 44px
 * on coarse pointers without changing the line height.
 */
export default function InfoTip({ term, children, label }: InfoTipProps) {
  const tip = useTip()
  const entry = term ? getGlossaryEntry(term) : undefined
  const content = children ?? entry?.short
  if (!content) return null
  const name = label ?? (entry ? `About ${entry.term}` : 'More information')

  return (
    <span {...tip.wrapperProps} className="relative inline-flex align-middle">
      <button
        {...tip.triggerProps}
        aria-label={name}
        className="relative inline-grid size-6 place-items-center rounded-full text-gray-500 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-blue-600 pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 pointer-coarse:after:z-10 pointer-coarse:after:size-11 pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:content-['']"
      >
        <span
          aria-hidden="true"
          className="grid size-4 place-items-center rounded-full border border-current text-[10px] font-semibold leading-none"
        >
          i
        </span>
      </button>
      <TipBubble tip={tip} formula={entry?.formula} glossaryId={entry?.id}>
        {content}
      </TipBubble>
    </span>
  )
}
