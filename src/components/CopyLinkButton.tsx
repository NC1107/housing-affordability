import { useEffect, useRef, useState } from 'react'

interface CopyLinkButtonProps {
  getUrl: () => string
}

type CopyStatus = 'idle' | 'copied' | 'failed'

export default function CopyLinkButton({ getUrl }: CopyLinkButtonProps) {
  const [status, setStatus] = useState<CopyStatus>('idle')
  const resetTimer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => () => clearTimeout(resetTimer.current), [])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getUrl())
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
    clearTimeout(resetTimer.current)
    resetTimer.current = setTimeout(() => setStatus('idle'), 2500)
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleCopy}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1" />
        </svg>
        Copy link
      </button>
      <p role="status" aria-live="polite" className="mt-1 text-xs text-gray-500 min-h-4">
        {status === 'copied' && 'Link copied. It holds your rounded income and debts, loan and filing settings, work ZIP and map view, never an address.'}
        {status === 'failed' && 'Could not copy the link. Your browser blocked clipboard access.'}
      </p>
    </div>
  )
}
