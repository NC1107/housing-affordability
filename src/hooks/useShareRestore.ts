import { useEffect, useRef } from 'react'
import type { HousingDataEntry } from '../types'
import type { ShareState } from '../utils/urlState'

interface ShareRestoreOptions {
  share: ShareState
  entriesReady: boolean
  entryByZip: ReadonlyMap<string, HousingDataEntry>
  selectedState: string | null
  onSelectState: (stateCode: string) => void
  onSelectZip: (entry: HousingDataEntry) => void
  onCommuteMinutes: (minutes: number) => void
  onWorkZip: (zip: string) => Promise<unknown>
}

/** Replays the view captured from a share link once the housing data is available. */
export function useShareRestore({
  share,
  entriesReady,
  entryByZip,
  selectedState,
  onSelectState,
  onSelectZip,
  onCommuteMinutes,
  onWorkZip,
}: ShareRestoreOptions) {
  const pendingView = useRef(share.view || share.workZip ? share : null)
  const workRestored = useRef(false)

  useEffect(() => {
    if (!entriesReady || !share.workZip || workRestored.current) return
    workRestored.current = true
    onCommuteMinutes(share.commuteMinutes)
    void onWorkZip(share.workZip)
  }, [entriesReady, share, onCommuteMinutes, onWorkZip])

  useEffect(() => {
    const pending = pendingView.current
    if (!pending || !entriesReady) return

    const zipEntry = pending.zip ? entryByZip.get(pending.zip) : undefined
    const targetState = pending.workZip ? null : pending.state ?? zipEntry?.state ?? null

    if (targetState && selectedState !== targetState) {
      onSelectState(targetState)
      return
    }
    if (zipEntry) onSelectZip(zipEntry)
    pendingView.current = null
  }, [entriesReady, entryByZip, selectedState, onSelectState, onSelectZip])
}
