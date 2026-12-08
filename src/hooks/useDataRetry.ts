import { useCallback, useEffect, useRef } from 'react'
import { housingStore, retryFailedData } from '../services/housingData'

const RETRY_DELAYS_MS = [2000, 5000, 12000]

/**
 * Asks again for housing files that failed, after a growing pause, so a dropped connection heals on its own.
 * Once the automatic tries are spent it stops, and the returned function is the visitor's way to start over.
 */
export function useDataRetry(failed: ReadonlySet<string>): () => void {
  const attempts = useRef(0)

  useEffect(() => {
    if (failed.size === 0 || attempts.current >= RETRY_DELAYS_MS.length) return
    const timer = setTimeout(() => {
      attempts.current += 1
      void retryFailedData().then(() => {
        if (housingStore.getSnapshot().failed.size === 0) attempts.current = 0
      })
    }, RETRY_DELAYS_MS[attempts.current])
    return () => clearTimeout(timer)
  }, [failed])

  return useCallback(() => {
    attempts.current = 0
    void retryFailedData()
  }, [])
}
