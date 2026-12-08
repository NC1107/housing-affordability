import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

const HOVER_CLOSE_DELAY_MS = 150
const POPOVER_WIDTH = 288
const VIEWPORT_MARGIN = 8
const GAP = 4

function supportsPopover(): boolean {
  return typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype
}

/**
 * Behavior shared by InfoTip and Term. The bubble stays in the DOM next to its trigger so keyboard order and
 * aria-describedby work, and it uses the top layer when available so scrolling or clipping parents cannot cut it off.
 */
export function useTip() {
  const id = useId()
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  // A click pins the bubble so moving the pointer away does not close it.
  const [pinned, setPinned] = useState(false)
  // Starts false so server and first client render agree.
  const [native, setNative] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => setNative(supportsPopover()), [])
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const close = useCallback(() => {
    clearTimeout(closeTimer.current)
    setOpen(false)
    setPinned(false)
  }, [])

  useLayoutEffect(() => {
    const bubble = bubbleRef.current
    const trigger = triggerRef.current
    if (!native || !bubble || !trigger) return
    if (!open) {
      if (bubble.matches(':popover-open')) bubble.hidePopover()
      return
    }
    if (!bubble.matches(':popover-open')) bubble.showPopover()
    const rect = trigger.getBoundingClientRect()
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)
    const left = Math.min(
      Math.max(rect.left + rect.width / 2 - width / 2, VIEWPORT_MARGIN),
      window.innerWidth - width - VIEWPORT_MARGIN,
    )
    bubble.style.cssText = `position:fixed;inset:auto;margin:0;width:${width}px;left:${left}px;top:0`
    const below = rect.bottom + GAP
    const above = rect.top - GAP - bubble.offsetHeight
    const fitsBelow = below + bubble.offsetHeight <= window.innerHeight - VIEWPORT_MARGIN
    const fitsAbove = above >= VIEWPORT_MARGIN
    // A tip in a field's label row would cover the very field it explains, so it opens upward when it can.
    const labelRow = trigger.closest('div')?.nextElementSibling
    const coversField = !!labelRow && (labelRow.matches('input, select, textarea') || labelRow.querySelector('input, select, textarea') !== null)
    const top = coversField && fitsAbove ? above : fitsBelow ? below : Math.max(VIEWPORT_MARGIN, above)
    bubble.style.top = `${top}px`
  }, [open, native])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // Esc closes the tip only, not the dialog or sheet that contains it.
      event.stopPropagation()
      const hadFocusInside = bubbleRef.current?.contains(document.activeElement)
      close()
      if (hadFocusInside) triggerRef.current?.focus()
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target) || bubbleRef.current?.contains(target)) return
      close()
    }
    function onViewportChange(event: Event) {
      if (bubbleRef.current?.contains(event.target as Node)) return
      close()
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open, close])

  const textId = `${id}-text`

  const wrapperProps = {
    ref: wrapperRef,
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      clearTimeout(closeTimer.current)
      setOpen(true)
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType !== 'mouse' || pinned) return
      clearTimeout(closeTimer.current)
      closeTimer.current = setTimeout(() => setOpen(false), HOVER_CLOSE_DELAY_MS)
    },
    onBlur: (event: React.FocusEvent) => {
      const next = event.relatedTarget as Node | null
      if (!next) return
      if (wrapperRef.current?.contains(next) || bubbleRef.current?.contains(next)) return
      close()
    },
  }

  const triggerProps = {
    ref: triggerRef,
    type: 'button' as const,
    'aria-expanded': open,
    'aria-describedby': textId,
    onClick: () => {
      if (open && pinned) {
        close()
        return
      }
      clearTimeout(closeTimer.current)
      setOpen(true)
      setPinned(true)
    },
    // Only keyboard focus opens the bubble: a tap focuses too, and its click must be the one that decides.
    onFocus: (event: React.FocusEvent<HTMLButtonElement>) => {
      if (event.currentTarget.matches(':focus-visible')) setOpen(true)
    },
  }

  const bubbleProps = {
    ref: bubbleRef,
    id: `${id}-bubble`,
    hidden: !open && !native,
    className: native ? '' : 'absolute left-0 top-full z-40 mt-1 w-72 max-w-[calc(100vw-1rem)]',
    ...(native ? { popover: 'manual' } : {}),
  } as const

  return { open, textId, wrapperProps, triggerProps, bubbleProps }
}
