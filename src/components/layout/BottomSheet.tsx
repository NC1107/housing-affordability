import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

export type Snap = 'peek' | 'half' | 'full'

const ORDER: readonly Snap[] = ['peek', 'half', 'full']
const PEEK_HEIGHT = 'calc(var(--sheet-peek) + env(safe-area-inset-bottom))'
const SNAP_HEIGHT: Record<Snap, string> = { peek: PEEK_HEIGHT, half: '50%', full: 'calc(100% - 0.5rem)' }
const DRAG_THRESHOLD_PX = 6

const HANDLE_LABEL: Record<Snap, string> = {
  peek: 'Show results panel',
  half: 'Expand results panel to full height',
  full: 'Collapse results panel',
}

export interface BottomSheetHandle {
  focusHandle: () => void
}

interface BottomSheetProps {
  snap: Snap
  onSnap: (snap: Snap) => void
  /** The one-line verdict in the peek state. */
  peekLine: ReactNode
  children: ReactNode
  label: string
}

/**
 * A non-modal sheet over the map. Only the handle and header drag it, so panning the map and scrolling the
 * content never move it. Below the half state the content is inert so it cannot take focus unseen.
 */
const BottomSheet = forwardRef<BottomSheetHandle, BottomSheetProps>(function BottomSheet({ snap, onSnap, peekLine, children, label }, ref) {
  const sheetRef = useRef<HTMLElement>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ startY: number; startHeight: number; active: boolean } | null>(null)
  const [liveHeight, setLiveHeight] = useState<number | null>(null)
  const peeking = snap === 'peek'

  useImperativeHandle(ref, () => ({ focusHandle: () => handleRef.current?.focus() }), [])

  function bounds() {
    const parent = sheetRef.current?.parentElement
    const full = (parent?.clientHeight ?? 600) - 8
    const peek = sheetRef.current ? parseFloat(getComputedStyle(sheetRef.current).minHeight) || 96 : 96
    return { full, half: (parent?.clientHeight ?? 600) / 2, peek }
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || !sheetRef.current) return
    drag.current = { startY: event.clientY, startHeight: sheetRef.current.offsetHeight, active: false }
  }

  function onPointerMove(event: PointerEvent) {
    const state = drag.current
    if (!state) return
    const dy = event.clientY - state.startY
    if (!state.active) {
      if (Math.abs(dy) < DRAG_THRESHOLD_PX) return
      state.active = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const { full, peek } = bounds()
    setLiveHeight(Math.min(full, Math.max(peek, state.startHeight - dy)))
  }

  function onPointerEnd() {
    const state = drag.current
    drag.current = null
    if (!state?.active || liveHeight === null) return
    const { full, half, peek } = bounds()
    const candidates: [Snap, number][] = [['peek', peek], ['half', half], ['full', full]]
    const nearest = candidates.reduce((best, c) => (Math.abs(c[1] - liveHeight) < Math.abs(best[1] - liveHeight) ? c : best))
    setLiveHeight(null)
    onSnap(nearest[0])
  }

  function cycle() {
    onSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'half')
  }

  function onHandleKey(event: KeyboardEvent) {
    const index = ORDER.indexOf(snap)
    if (event.key === 'ArrowUp' && index < 2) {
      event.preventDefault()
      onSnap(ORDER[index + 1])
    } else if (event.key === 'ArrowDown' && index > 0) {
      event.preventDefault()
      onSnap(ORDER[index - 1])
    }
  }

  function onSheetKey(event: KeyboardEvent) {
    if (event.key !== 'Escape' || peeking) return
    event.stopPropagation()
    onSnap('peek')
    handleRef.current?.focus()
  }

  const inertProps = (peeking ? { inert: '' } : {}) as Record<string, string>

  return (
    <section
      ref={sheetRef}
      aria-label={label}
      onKeyDown={onSheetKey}
      style={{ height: liveHeight ?? SNAP_HEIGHT[snap], minHeight: PEEK_HEIGHT }}
      className={`absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t border-gray-200 bg-white shadow-[0_-8px_24px_rgb(0_0_0/0.15)]
        ${liveHeight === null ? 'transition-[height] duration-300 ease-out motion-reduce:transition-none' : ''}`}
      data-snap={snap}
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        className="shrink-0 cursor-grab touch-none select-none"
      >
        <button
          ref={handleRef}
          type="button"
          aria-label={HANDLE_LABEL[snap]}
          aria-expanded={!peeking}
          onClick={cycle}
          onKeyDown={onHandleKey}
          className="mx-auto flex h-6 w-full items-center justify-center rounded-t-2xl pointer-coarse:h-8 focus-visible:-outline-offset-2"
        >
          <span aria-hidden="true" className="h-1 w-10 rounded-full bg-gray-400" />
        </button>
        <div className="px-4 pb-3 text-sm font-semibold leading-snug text-gray-900" data-testid="sheet-peek">{peekLine}</div>
      </div>
      <div {...inertProps} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-gray-100 ${peeking ? 'invisible' : ''}`}>
        {children}
      </div>
    </section>
  )
})

export default BottomSheet
