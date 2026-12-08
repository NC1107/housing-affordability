import { useEffect, useRef, useState, type ReactNode } from 'react'
import ThemeButton from '../ThemeButton'

export type StepId = 'you' | 'area' | 'results'

export interface StepState {
  id: StepId
  label: string
  done: boolean
}

interface StepperProps {
  steps: readonly StepState[]
  current: StepId
  onStep: (id: StepId) => void
}

export function Stepper({ steps, current, onStep }: StepperProps) {
  return (
    <nav aria-label="Progress" className="shrink-0">
      <ol className="flex items-center gap-1">
        {steps.map((step, index) => {
          const active = step.id === current
          return (
            <li key={step.id} className="flex items-center gap-1">
              {index > 0 && <span aria-hidden="true" className="h-px w-3 bg-gray-300" />}
              <button
                type="button"
                id={`step-${step.id}`}
                onClick={() => onStep(step.id)}
                aria-current={active ? 'step' : undefined}
                className={`ctl inline-flex items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-colors
                  ${active ? 'bg-blue-50 text-blue-800' : 'text-gray-700 hover:bg-gray-100'}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-5 place-items-center rounded-full text-xs font-semibold ${step.done ? 'bg-blue-600 text-on-accent' : 'border border-gray-400 text-gray-700'}`}
                >
                  {step.done ? '✓' : index + 1}
                </span>
                {step.label}
                {step.done && <span className="sr-only"> (done)</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true, className: 'size-5' } as const

interface ShareButtonProps {
  getShare: () => { url: string; summary: string }
  /** Hide the word below the wide breakpoint to keep the bar on one line. */
  compact?: boolean
}

type CopyStatus = { kind: 'idle' } | { kind: 'copied'; summary: string } | { kind: 'failed' }

export function ShareButton({ getShare, compact = false }: ShareButtonProps) {
  const [status, setStatus] = useState<CopyStatus>({ kind: 'idle' })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    try {
      const share = getShare()
      await navigator.clipboard.writeText(share.url)
      setStatus({ kind: 'copied', summary: share.summary })
    } catch {
      setStatus({ kind: 'failed' })
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus({ kind: 'idle' }), 4000)
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={copy}
        aria-label={compact ? 'Share' : undefined}
        className="ctl inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
      >
        <svg {...ICON} className="size-4">
          <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
        </svg>
        {!compact && 'Share'}
      </button>
      <div role="status" aria-live="polite" className={status.kind === 'idle' ? 'sr-only' : 'absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-800 shadow-lg'}>
        {status.kind === 'copied' && `Link copied. ${status.summary}`}
        {status.kind === 'failed' && 'Could not copy the link. Your browser blocked clipboard access.'}
      </div>
    </div>
  )
}

interface TopBarProps {
  steps?: ReactNode
  search: ReactNode
  share: ReactNode
  /** Glossary shows as text from the wide breakpoint and as an icon below it. */
  compact: boolean
}

export default function TopBar({ steps, search, share, compact }: TopBarProps) {
  return (
    <header className="flex h-[var(--topbar-height)] shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3">
      <h1 className="shrink-0 text-lg font-bold leading-none text-gray-900">
        <a href="/" className="rounded focus-visible:outline-offset-4">AffordZip</a>
      </h1>
      {steps}
      <div className="min-w-0 flex-1 md:max-w-sm">{search}</div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <a
          href="/glossary"
          target="_blank"
          rel="noopener"
          aria-label={compact ? 'Glossary (opens in a new tab)' : undefined}
          className="ctl inline-flex items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg {...ICON} className="size-4">
            <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7" />
          </svg>
          {!compact && (
            <>
              Glossary<span className="sr-only"> (opens in a new tab)</span>
            </>
          )}
        </a>
        <ThemeButton />
        {share}
      </div>
    </header>
  )
}
