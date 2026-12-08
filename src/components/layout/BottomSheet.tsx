import { forwardRef, useEffect, useId, useLayoutEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { escapeOwnedElsewhere } from '../../utils/escapeOwner'

export type Snap = 'peek' | 'half' | 'full'

const ORDER: readonly Snap[] = ['peek', 'half', 'full']
const PEEK_HEIGHT = 'calc(var(--sheet-peek) + env(safe-area-inset-bottom))'
const FULL_GAP_PX = 8
const DRAG_THRESHOLD_PX = 6
/** How far ahead of the finger a fling is projected before the nearest snap is chosen. */
const FLING_PROJECTION_MS = 150
const VELOCITY_WINDOW_MS = 100

export interface BottomSheetHandle {
  focusHandle: () => void
}

interface BottomSheetProps {
  snap: Snap
  onSnap: (snap: Snap) => void
  /** The one-line verdict in the peek state. */
  peekLine: ReactNode
  /** What activating the header does, spoken after the visible peek line. */
  action: string
  children: ReactNode
  label: string
  /** Docks the sheet to the right edge as a full-height column, for phones held sideways. */
  docked?: boolean
  /** The content scrolls back to the top whenever this changes, so a new view never opens mid-page. */
  resetKey: string
  /** A control that must stay in view while the content scrolls, such as the tab bar. It sits above the scroller. */
  stickyHeader?: ReactNode
}

function visibleNow(sheet: HTMLElement): number {
  return sheet.parentElement!.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top
}

interface PointerSample {
  y: number
  t: number
}

/**
 * A non-modal sheet over the map. Only the handle and header drag it, so panning the map and scrolling the
 * content never move it. Below the half state the content is inert so it cannot take focus unseen.
 */
const BottomSheet = forwardRef<BottomSheetHandle, BottomSheetProps>(function BottomSheet(
  { snap, onSnap, peekLine, action, children, label, docked = false, resetKey, stickyHeader },
  ref,
) {
  const sheetRef = useRef<HTMLElement>(null)
  const handleRef = useRef<HTMLButtonElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const justDragged = useRef(false)
  const [liveHeight, setLiveHeight] = useState<number | null>(null)
  const [parentHeight, setParentHeight] = useState<number | null>(null)
  const peeking = snap === 'peek'
  const peekId = useId()
  const actionId = useId()

  useLayoutEffect(() => {
    const parent = sheetRef.current?.parentElement
    if (!parent) return undefined
    const measure = () => setParentHeight(parent.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])

  // The sheet keeps one fixed height and slides by transform, so a snap never counts as a layout shift.
  // A sideways phone has no room for a half-height panel, so there the open states fill the docked column.
  const fullHeight = parentHeight === null ? null : docked ? parentHeight : parentHeight - FULL_GAP_PX
  const visibleHeight = liveHeight !== null
    ? `${liveHeight}px`
    : snap === 'peek' || fullHeight === null
      ? PEEK_HEIGHT
      : snap === 'half' && !docked
        ? `${parentHeight! / 2}px`
        : `${fullHeight}px`
  const hidden = fullHeight === null ? `calc(100% - ${visibleHeight})` : `calc(${fullHeight}px - ${visibleHeight})`

  useImperativeHandle(ref, () => ({ focusHandle: () => handleRef.current?.focus() }), [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [resetKey])

  function bounds() {
    const parent = sheetRef.current?.parentElement
    const parentHeight = parent?.clientHeight ?? 600
    const full = docked ? parentHeight : parentHeight - 8
    const peek = sheetRef.current ? parseFloat(getComputedStyle(sheetRef.current).minHeight) || 96 : 96
    return { full, half: docked ? full : parentHeight / 2, peek }
  }

  // Listening on the window instead of capturing the pointer keeps the handle button's click working,
  // and still follows a fast mouse drag that leaves the handle between two move events.
  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || !sheetRef.current) return
    const state = { startY: event.clientY, startHeight: visibleNow(sheetRef.current), active: false, height: null as number | null }
    const samples: PointerSample[] = [{ y: event.clientY, t: event.timeStamp }]

    const move = (e: globalThis.PointerEvent) => {
      samples.push({ y: e.clientY, t: e.timeStamp })
      const dy = e.clientY - state.startY
      if (!state.active && Math.abs(dy) < DRAG_THRESHOLD_PX) return
      state.active = true
      const { full, peek } = bounds()
      state.height = Math.min(full, Math.max(peek, state.startHeight - dy))
      setLiveHeight(state.height)
    }
    const end = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (!state.active || state.height === null) return
      const { full, half, peek } = bounds()
      // A finger that rests before lifting has no fling, so the window ends at release rather than at the last move.
      const recent = samples.filter((s) => s.t >= e.timeStamp - VELOCITY_WINDOW_MS)
      const span = recent.length > 1 ? recent[recent.length - 1].t - recent[0].t : 0
      // Finger moving up grows the sheet, so the height velocity is the negative of the pointer's.
      const heightVelocity = span > 0 ? -(recent[recent.length - 1].y - recent[0].y) / span : 0
      const projected = Math.min(full, Math.max(peek, state.height + heightVelocity * FLING_PROJECTION_MS))
      const candidates: [Snap, number][] = [['peek', peek], ['half', half], ['full', full]]
      const nearest = candidates.reduce((best, c) => (Math.abs(c[1] - projected) < Math.abs(best[1] - projected) ? c : best))
      setLiveHeight(null)
      justDragged.current = true
      setTimeout(() => { justDragged.current = false }, 0)
      onSnap(nearest[0])
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  function cycle() {
    if (justDragged.current) return
    if (docked) onSnap(peeking ? 'half' : 'peek')
    else onSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'half')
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

  // The sheet is not modal, so Esc folds it away wherever focus is, unless a smaller layer owns that Esc.
  useEffect(() => {
    if (peeking) return
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || escapeOwnedElsewhere()) return
      const focusWasInside = sheetRef.current?.contains(document.activeElement) ?? false
      onSnap('peek')
      if (focusWasInside || document.activeElement === document.body) handleRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [peeking, onSnap])

  const inertProps = (peeking ? { inert: '' } : {}) as Record<string, string>
  const position = docked ? 'bottom-0 right-0 w-[min(24rem,55vw)] rounded-tl-2xl border-l border-t' : 'inset-x-0 bottom-0 rounded-t-2xl border-t'

  return (
    <section
      ref={sheetRef}
      aria-label={label}
      style={{ height: fullHeight ?? (docked ? '100%' : `calc(100% - ${FULL_GAP_PX}px)`), transform: `translateY(${hidden})` }}
      className={`absolute z-30 flex flex-col border-gray-200 bg-white shadow-[0_-8px_24px_rgb(0_0_0/0.15)] ${position}
        ${liveHeight === null ? 'transition-transform duration-300 ease-out motion-reduce:transition-none' : ''}`}
      data-snap={snap}
      data-docked={docked}
    >
      <div onPointerDown={onPointerDown} className="relative shrink-0 cursor-grab touch-none select-none rounded-t-2xl">
        {/* The button covers the whole header, so the tap target is the grip and the verdict line together. */}
        <button
          ref={handleRef}
          type="button"
          aria-labelledby={`${peekId} ${actionId}`}
          aria-expanded={!peeking}
          onClick={cycle}
          onKeyDown={onHandleKey}
          data-sheet-handle
          className="absolute inset-0 flex justify-center rounded-t-2xl pt-2 focus-visible:-outline-offset-2"
        >
          <span aria-hidden="true" className="h-1 w-10 rounded-full bg-gray-400" />
          <span id={actionId} className="sr-only">{action}</span>
        </button>
        <div id={peekId} className="pointer-events-none relative px-4 pb-3 pt-6 text-sm font-semibold leading-snug text-gray-900" data-testid="sheet-peek">{peekLine}</div>
      </div>
      {stickyHeader && (
        // Outside the scroller on purpose: a position:sticky layer left a stale white strip over the map after a snap.
        <div {...inertProps} className={`shrink-0 border-t border-gray-100 bg-white ${peeking ? 'invisible' : ''}`}>{stickyHeader}</div>
      )}
      <div
        ref={scrollRef}
        data-testid="sheet-scroll"
        {...inertProps}
        style={{ paddingBottom: `calc(${hidden} + env(safe-area-inset-bottom) + 1rem)` }}
        className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${stickyHeader ? '' : 'border-t border-gray-100'} ${peeking ? 'invisible' : ''}`}
      >
        {children}
      </div>
    </section>
  )
})

export default BottomSheet
