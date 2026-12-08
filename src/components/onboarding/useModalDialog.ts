import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** A closed info-tip bubble is display:none in the top layer, so its link must not count as the last stop. */
function inClosedPopover(el: HTMLElement): boolean {
  const popover = el.closest('[popover]')
  if (!popover) return false
  try {
    return !popover.matches(':popover-open')
  } catch {
    return false
  }
}

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden], [inert]') && !inClosedPopover(el))
}

/**
 * Modal behavior for a dialog portaled into document.body: the rest of the page becomes inert and
 * unscrollable, Tab stays inside, Esc calls onEscape, and focus returns to where it came from on close.
 */
export function useModalDialog(dialogRef: RefObject<HTMLElement>, overlayRef: RefObject<HTMLElement>, onEscape: () => void) {
  const escape = useRef(onEscape)
  escape.current = onEscape

  useEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const madeInert: Element[] = []
    for (const sibling of Array.from(document.body.children)) {
      if (sibling === overlay || sibling.hasAttribute('inert')) continue
      sibling.setAttribute('inert', '')
      madeInert.push(sibling)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      for (const el of madeInert) el.removeAttribute('inert')
      document.body.style.overflow = previousOverflow
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [overlayRef])

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      escape.current()
      return
    }
    if (event.key !== 'Tab' || !dialogRef.current) return
    const items = focusableIn(dialogRef.current)
    if (items.length === 0) {
      event.preventDefault()
      dialogRef.current.focus()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return { onKeyDown }
}
