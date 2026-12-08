import { useEffect, useRef, useState } from 'react'
import type { HousingDataEntry } from '../types'
import type { ShareState } from '../utils/urlState'

interface ShareRestoreOptions {
  share: ShareState
  /** True once the national file is loaded, so a ZIP can be traced to its state. */
  ready: boolean
  stateOfZip: (zip: string) => string | null
  /** Every ZIP of the states loaded so far. */
  entryByZip: ReadonlyMap<string, HousingDataEntry>
  /** Codes of the states whose file has loaded or failed to. */
  settledStates: ReadonlySet<string>
  selectedState: string | null
  onSelectState: (stateCode: string) => void
  onSelectZip: (entry: HousingDataEntry) => void
  onCommuteMinutes: (minutes: number) => void
  /** Resolves true when the commute filter was applied, false when it had to be left off. */
  onWorkZip: (zip: string) => Promise<boolean>
}

/** Replays the view captured from a share link once the data it points at is available. */
export function useShareRestore({
  share,
  ready,
  stateOfZip,
  entryByZip,
  settledStates,
  selectedState,
  onSelectState,
  onSelectZip,
  onCommuteMinutes,
  onWorkZip,
}: ShareRestoreOptions) {
  const pendingView = useRef(share.view || share.workZip ? share : null)
  const workRestored = useRef(false)
  const [workOutcome, setWorkOutcome] = useState<'applied' | 'dropped' | null>(null)

  useEffect(() => {
    if (!ready || !share.workZip || workRestored.current) return
    workRestored.current = true
    onCommuteMinutes(share.commuteMinutes)
    void onWorkZip(share.workZip).then((applied) => setWorkOutcome(applied ? 'applied' : 'dropped'))
  }, [ready, share, onCommuteMinutes, onWorkZip])

  useEffect(() => {
    const pending = pendingView.current
    if (!pending || !ready) return
    // Whether the commute filter holds decides which view the link means, so the view waits for that answer.
    if (pending.workZip && workOutcome === null) return

    const zipState = pending.zip ? stateOfZip(pending.zip) : null
    // The router places any five digits in some state, so a bare ZIP is trusted only once that state's file lists it.
    if (pending.zip && zipState && !pending.state) {
      if (!settledStates.has(zipState)) return
      if (!entryByZip.has(pending.zip)) {
        pendingView.current = null
        return
      }
    }
    // A commute filter frames its own area; if it had to be dropped, the link's state view is still worth restoring.
    const targetState = pending.workZip && workOutcome !== 'dropped' ? null : pending.state ?? zipState
    if (targetState && selectedState !== targetState) {
      onSelectState(targetState)
      return
    }
    if (pending.zip && zipState) {
      const entry = entryByZip.get(pending.zip)
      if (!entry) {
        if (!settledStates.has(zipState)) return
      } else onSelectZip(entry)
    }
    pendingView.current = null
  }, [ready, workOutcome, stateOfZip, entryByZip, settledStates, selectedState, onSelectState, onSelectZip])
}
