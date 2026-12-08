import { useEffect, useState } from 'react'
import { lookupRushHour, type RushHourEstimate, type RushHourLookup } from '../services/rushHour'

export type RushHourState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; estimate: RushHourEstimate }

/** Fetches the rush hour index for the work ZIP, and only once the visitor turns rush hour on. */
export function useRushHourEstimate(
  workZip: string | null,
  enabled: boolean,
  load: (zip: string) => Promise<RushHourLookup> = lookupRushHour,
): RushHourState {
  const [found, setFound] = useState<{ zip: string; lookup: RushHourLookup } | null>(null)

  useEffect(() => {
    if (!enabled || !workZip) return
    let cancelled = false
    void load(workZip).then((lookup) => {
      if (!cancelled) setFound({ zip: workZip, lookup })
    })
    return () => {
      cancelled = true
    }
  }, [enabled, workZip, load])

  if (!enabled || !workZip) return { status: 'off' }
  if (found?.zip !== workZip) return { status: 'loading' }
  return found.lookup.status === 'ready' ? { status: 'ready', estimate: found.lookup.estimate } : { status: 'unavailable' }
}
