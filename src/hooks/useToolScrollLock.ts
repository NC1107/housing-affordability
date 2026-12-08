import { useEffect } from 'react'

const GUIDE_HASH = '#guide'
const GUIDE_AREA = '[data-guide-area]'

/**
 * On a phone the tool fills the screen and the guide waits below it. Scrolling the document there would slide the map
 * and sheet away, so the page is locked to the tool unless the visitor asked for the guide.
 */
export function useToolScrollLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    const sync = () => {
      const lock = window.location.hash !== GUIDE_HASH
      root.toggleAttribute('data-tool-lock', lock)
      // The guide stays in the markup for crawlers, but while the page cannot scroll its links would take focus unseen.
      document.querySelector(GUIDE_AREA)?.toggleAttribute('inert', lock)
      if (lock && window.scrollY !== 0) window.scrollTo(0, 0)
    }
    // A browser can still scroll a locked page to reveal a focused field; the tool never wants that.
    const keepAtTop = () => {
      if (root.hasAttribute('data-tool-lock') && window.scrollY !== 0) window.scrollTo(0, 0)
    }
    sync()
    window.addEventListener('hashchange', sync)
    window.addEventListener('scroll', keepAtTop, { passive: true })
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('scroll', keepAtTop)
      root.removeAttribute('data-tool-lock')
      document.querySelector(GUIDE_AREA)?.removeAttribute('inert')
    }
  }, [enabled])
}
