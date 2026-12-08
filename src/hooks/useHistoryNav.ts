import { useCallback, useEffect, useRef } from 'react'
import { backClosesCard, readNavEntry, sameSnapshot, toHistoryState, type NavSnapshot } from '../utils/navHistory'

const RESTORE_GIVE_UP_MS = 6000

interface HistoryNavOptions {
  snapshot: NavSnapshot
  /** Moves the app to a view Back or Forward landed on. */
  onRestore: (snap: NavSnapshot) => void
  /** True while a share link is still being replayed, so those steps replace the entry instead of stacking on it. */
  isSettling: () => boolean
}

/**
 * Keeps one entry per view the visitor opened (state, ZIP card, tab), so Back and the phone back gesture
 * step through them instead of leaving the site. The address bar never changes, which keeps share links as they are.
 */
export function useHistoryNav({ snapshot, onRestore, isSettling }: HistoryNavOptions): { closeCardWithBack: () => boolean } {
  const shown = useRef(snapshot)
  const restoring = useRef<{ target: NavSnapshot; timer: number } | null>(null)
  const latest = useRef({ snapshot, onRestore, isSettling })
  latest.current = { snapshot, onRestore, isSettling }

  useEffect(() => {
    window.history.replaceState(toHistoryState(latest.current.snapshot, false), '')
    function onPop(event: PopStateEvent) {
      const entry = readNavEntry(event.state)
      if (!entry) return
      shown.current = entry.snap
      if (sameSnapshot(latest.current.snapshot, entry.snap)) return
      if (restoring.current) window.clearTimeout(restoring.current.timer)
      restoring.current = {
        target: entry.snap,
        // A view that cannot be reached (its data failed to load) must not stop later changes from being recorded.
        timer: window.setTimeout(() => {
          restoring.current = null
        }, RESTORE_GIVE_UP_MS),
      }
      latest.current.onRestore(entry.snap)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const pending = restoring.current
    if (pending) {
      if (sameSnapshot(snapshot, pending.target)) {
        window.clearTimeout(pending.timer)
        restoring.current = null
      }
      return
    }
    if (sameSnapshot(snapshot, shown.current)) return
    const replace = latest.current.isSettling()
    const opener = !replace && snapshot.zip !== null && shown.current.zip === null
    window.history[replace ? 'replaceState' : 'pushState'](toHistoryState(snapshot, opener), '')
    shown.current = snapshot
  }, [snapshot])

  const closeCardWithBack = useCallback(() => {
    if (!backClosesCard(window.history.state)) return false
    window.history.back()
    return true
  }, [])

  return { closeCardWithBack }
}
