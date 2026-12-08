import type { ReactNode } from 'react'
import { getGlossaryEntry } from '../data/glossary'
import TipBubble from './TipBubble'
import { useTip } from './useTip'

interface TermProps {
  /** Glossary entry id. */
  id: string
  /** Visible words, defaulting to the entry's own term. */
  children?: ReactNode
}

/** Inline jargon with a dotted underline that opens the same bubble as InfoTip. Unknown ids render as plain text. */
export default function Term({ id, children }: TermProps) {
  const tip = useTip()
  const entry = getGlossaryEntry(id)
  if (!entry) return <>{children ?? id}</>

  return (
    <span {...tip.wrapperProps} className="relative inline">
      <button
        {...tip.triggerProps}
        className="relative inline cursor-help border-b border-dotted border-current p-0 text-inherit focus-visible:outline-2 focus-visible:outline-blue-600 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3 pointer-coarse:after:content-['']"
      >
        {children ?? entry.term}
      </button>
      <TipBubble tip={tip} formula={entry.formula} glossaryId={entry.id}>
        {entry.short}
      </TipBubble>
    </span>
  )
}
