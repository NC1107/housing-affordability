import type { ReactNode } from 'react'
import { getGlossaryEntry, glossaryHref } from '../data/glossary'
import type { useTip } from './useTip'

type Tip = ReturnType<typeof useTip>

interface TipBubbleProps {
  tip: Tip
  children: ReactNode
  formula?: string
  glossaryId?: string
}

/** The text sits in its own element so aria-describedby reads the definition without the link. */
export default function TipBubble({ tip, children, formula, glossaryId }: TipBubbleProps) {
  const { bubbleProps, textId } = tip
  const { className, ...rest } = bubbleProps
  return (
    <span
      {...rest}
      className={`${className} rounded-lg border border-gray-300 bg-white p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-gray-900 shadow-lg`}
    >
      <span id={textId} role="tooltip" className="block">
        {children}
      </span>
      {formula && (
        <span className="mt-2 block rounded bg-gray-100 px-2 py-1.5 font-mono text-[11px] leading-snug text-gray-700">{formula}</span>
      )}
      {glossaryId && getGlossaryEntry(glossaryId) && (
        <a
          href={glossaryHref(glossaryId)}
          target="_blank"
          rel="noopener"
          className="mt-2 inline-block rounded text-blue-700 underline underline-offset-2 hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          Full definition in the glossary<span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </span>
  )
}
