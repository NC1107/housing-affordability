import { useEffect, useState } from 'react'
import { lookupRushHour, type RushHourEstimate, type RushHourLookup } from '../services/rushHour'

export type RushHourState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; estimate: RushHourEstimate }

/** Both estimates appear whenever there is a work ZIP, so the index loads whichever one is chosen. */
export function useRushHourEstimate(
  workZip: string | null,
  load: (zip: string) => Promise<RushHourLookup> = lookupRushHour,
): RushHourState {
  const [found, setFound] = useState<{ zip: string; lookup: RushHourLookup } | null>(null)

  useEffect(() => {
    if (!workZip) return
    let cancelled = false
    void load(workZip).then((lookup) => {
      if (!cancelled) setFound({ zip: workZip, lookup })
    })
    return () => {
      cancelled = true
    }
  }, [workZip, load])

  if (!workZip) return { status: 'off' }
  if (found?.zip !== workZip) return { status: 'loading' }
  return found.lookup.status === 'ready' ? { status: 'ready', estimate: found.lookup.estimate } : { status: 'unavailable' }
}
