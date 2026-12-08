import { useEffect, useState } from 'react'

const INTENT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'] as const

/** True once the visitor has acted on the page. Focus moves made by the page itself do not count. */
export function useFirstInteraction(): boolean {
  const [interacted, setInteracted] = useState(false)
  useEffect(() => {
    if (interacted) return undefined
    const mark = () => setInteracted(true)
    for (const type of INTENT_EVENTS) window.addEventListener(type, mark, { once: true, passive: true, capture: true })
    return () => {
      for (const type of INTENT_EVENTS) window.removeEventListener(type, mark, { capture: true })
    }
  }, [interacted])
  return interacted
}
