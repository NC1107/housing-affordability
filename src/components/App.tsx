import { useState, useCallback, useRef, useReducer, useMemo, useEffect } from 'react'
import MapView, { type FitTarget } from './Map'
import SearchBar from './SearchBar'
import Controls from './Controls'
import HousingSummary from './HousingSummary'
import HousingTable from './HousingTable'
import AffordabilityForm from './AffordabilityForm'
import CollapsibleSection from './CollapsibleSection'
import ZipInfoBox from './ZipInfoBox'
import TableModal from './TableModal'
import CopyLinkButton from './CopyLinkButton'
import { applyShareState, buildShareUrl, decodeShareState, type ShareState } from '../utils/urlState'
import { dataUrl } from '../services/dataUrl'
import { buildStats, findWorkLocation, loadAllEntries, loadZctaBoundaries, summarizeStates } from '../services/housingData'
import { describeCommuteLookup, lookupCommuteTimes, reachableZips } from '../services/commute'
import { getEntryTier } from '../services/mortgage'
import { STATE_CODES, type StateCode } from '../services/tax'
import { expandStateAbbreviation } from '../utils/stateNames'
import { boundsOfPositions } from '../utils/geometry'
import { appReducer, initialAppState } from '../hooks/useAppReducer'
import type { AffordabilityInputs, HousingDataEntry, ZipMarker } from '../types'

const DEFAULT_AFFORDABILITY: AffordabilityInputs = {
  annualIncome: 47000,
  filingStatus: 'single',
  residenceState: null,
  tenure: 'buy',
  comfortPct: 30,
  downPaymentPct: 20,
  interestRate: 6.5,
  loanTermYears: 30,
  propertyTaxRate: 1.1,
  annualInsurance: 1500,
  monthlyDebts: 0,
  hoaMonthly: 0,
  frontDtiPct: 28,
  backDtiPct: 36,
  monthlySpending: 0,
  includeSpending: false,
  manualMaxPrice: null,
  useManualMaxPrice: false,
}

function asStateCode(code: string | null | undefined): StateCode | null {
  return code && (STATE_CODES as readonly string[]).includes(code) ? (code as StateCode) : null
}

export default function App() {
  const [state, dispatch] = useReducer(appReducer, initialAppState)
  const {
    searched, loading, zctaLoading, allEntries, stateGeoJson, selectedState, zctaGeoJson,
    error, zctaError, highlightedZip, focusZip, selectedZip, showUnaffordable,
    workLocation, commute, commuteMinutes,
  } = state

  const [initialShare] = useState(() => decodeShareState(window.location.search, DEFAULT_AFFORDABILITY))
  const pendingRestoreRef = useRef<ShareState | null>(
    initialShare.view || initialShare.workZip ? initialShare : null,
  )

  const [userInputs, setUserInputs] = useState<AffordabilityInputs>(() =>
    applyShareState(DEFAULT_AFFORDABILITY, initialShare),
  )
  const [maxPrice, setMaxPrice] = useState<number | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isTableModalOpen, setIsTableModalOpen] = useState(false)

  const hasIncome = userInputs.annualIncome !== null && userInputs.annualIncome > 0

  const workState = asStateCode(workLocation?.state)
  const autoState = workState ?? asStateCode(selectedState)

  const affordability = useMemo<AffordabilityInputs>(
    () => ({ ...userInputs, residenceState: userInputs.residenceState ?? autoState }),
    [userInputs, autoState],
  )
  // The nationwide choropleth must not change when a state is opened, so it ignores the selected state.
  const nationwideInputs = useMemo<AffordabilityInputs>(
    () => ({ ...userInputs, residenceState: userInputs.residenceState ?? workState }),
    [userInputs, workState],
  )

  const entryByZip = useMemo(() => new Map(allEntries.map((e) => [e.zip, e])), [allEntries])

  const commuteTimes = commute.status === 'loaded' && commute.lookup.status === 'ready' ? commute.lookup.times : null
  const commuteActive = workLocation !== null && commuteTimes !== null
  const reachable = useMemo(
    () => (commuteTimes ? reachableZips(commuteTimes, commuteMinutes) : null),
    [commuteTimes, commuteMinutes],
  )

  const scopeEntries = useMemo<HousingDataEntry[]>(() => {
    if (reachable) return allEntries.filter((e) => reachable.has(e.zip))
    if (selectedState) return allEntries.filter((e) => e.state === selectedState)
    return allEntries
  }, [allEntries, reachable, selectedState])

  const housingStats = useMemo(() => (searched ? buildStats(scopeEntries) : null), [searched, scopeEntries])

  const stateData = useMemo(
    () => (hasIncome ? summarizeStates(allEntries, nationwideInputs) : []),
    [allEntries, nationwideInputs, hasIncome],
  )

  const zipMarkers = useMemo<ZipMarker[]>(() => {
    if (!hasIncome || (!selectedState && !commuteActive)) return []
    const markers: ZipMarker[] = []
    for (const e of scopeEntries) {
      const tier = getEntryTier(e, affordability)
      if (tier === 'unknown') continue
      if (!showUnaffordable && tier === 'unaffordable') continue
      markers.push({ lat: e.lat, lon: e.lon, zip: e.zip, tier })
    }
    return markers
  }, [hasIncome, selectedState, commuteActive, scopeEntries, affordability, showUnaffordable])

  const filteredEntries = useMemo(() => {
    if (showUnaffordable || !hasIncome) return scopeEntries
    return scopeEntries.filter((e) => {
      const tier = getEntryTier(e, affordability)
      return tier === 'affordable' || tier === 'stretch'
    })
  }, [scopeEntries, showUnaffordable, hasIncome, affordability])

  const runSearch = useCallback(async () => {
    dispatch({ type: 'START_SEARCH' })
    try {
      let geoJson = stateGeoJson
      if (!geoJson) {
        const res = await fetch(dataUrl('us-states'))
        if (res.ok) geoJson = await res.json()
      }
      const entries = await loadAllEntries()
      dispatch({ type: 'SEARCH_DONE', allEntries: entries, stateGeoJson: geoJson ?? undefined })
    } catch (err) {
      dispatch({
        type: 'PATCH',
        patch: { error: err instanceof Error ? err.message : 'Search failed', loading: false },
      })
    }
  }, [stateGeoJson])

  const handleIncomeSearch = useCallback(() => {
    setSidebarOpen(false)
    return runSearch()
  }, [runSearch])

  const workZipRef = useRef<string | null>(null)
  const searchedRef = useRef(false)
  searchedRef.current = searched

  const applyWorkLocation = useCallback(
    async (location: NonNullable<typeof workLocation>) => {
      workZipRef.current = location.zip
      dispatch({ type: 'SET_WORK_LOCATION', location })
      if (!searchedRef.current) await runSearch()
      const lookup = await lookupCommuteTimes(location.zip)
      if (workZipRef.current === location.zip) {
        dispatch({ type: 'PATCH', patch: { commute: { status: 'loaded', lookup } } })
      }
    },
    [runSearch],
  )

  const handleWorkZipSubmit = useCallback(
    async (zip: string): Promise<string | null> => {
      const location = await findWorkLocation(zip)
      if (!location) return `ZIP ${zip} is not in our data. Check the code and try again.`
      await applyWorkLocation(location)
      return null
    },
    [applyWorkLocation],
  )

  const handleWorkZipClear = useCallback(() => {
    workZipRef.current = null
    dispatch({ type: 'CLEAR_WORK_LOCATION' })
  }, [])

  const handleStateClick = useCallback((stateCode: string) => {
    dispatch({ type: 'SELECT_STATE', stateCode })
  }, [])

  const handleBackToStates = useCallback(() => {
    dispatch({ type: 'BACK_TO_STATES' })
  }, [])

  const handleZipSelect = useCallback((lat: number, lon: number, zip: string) => {
    dispatch({ type: 'SELECT_ZIP', lat, lon, zip, _t: Date.now() })
    setSidebarOpen(false)
  }, [])

  const handleZipMarkerClick = useCallback((zip: string) => {
    dispatch({ type: 'CLICK_ZIP_MARKER', zip })
  }, [])

  const handleCloseZipInfo = useCallback(() => dispatch({ type: 'CLOSE_ZIP_INFO' }), [])

  const neededStatesKey = useMemo(() => {
    if (reachable) {
      const states = new Set<string>()
      if (workLocation?.state) states.add(workLocation.state)
      for (const e of scopeEntries) if (e.state) states.add(e.state)
      return [...states].sort().join(',')
    }
    return selectedState ?? ''
  }, [reachable, scopeEntries, workLocation, selectedState])

  useEffect(() => {
    if (!neededStatesKey) {
      dispatch({ type: 'PATCH', patch: { zctaGeoJson: null, zctaLoading: false, zctaError: null } })
      return
    }
    const codes = neededStatesKey.split(',')
    let cancelled = false
    dispatch({ type: 'PATCH', patch: { zctaLoading: true, zctaError: null } })
    Promise.all(codes.map((code) => loadZctaBoundaries(code))).then((results) => {
      if (cancelled) return
      const features = results.flatMap((r) => r?.features ?? [])
      const failed = results.some((r) => r === null)
      dispatch({
        type: 'PATCH',
        patch: {
          zctaGeoJson: features.length ? { type: 'FeatureCollection', features } : null,
          zctaLoading: false,
          zctaError: failed ? `ZIP boundary data is missing for part of this area. Showing ZIP dots instead.` : null,
        },
      })
    })
    return () => {
      cancelled = true
    }
  }, [neededStatesKey])

  useEffect(() => {
    const pending = pendingRestoreRef.current
    if (!pending) return
    runSearch().then(async () => {
      if (pending.workZip) {
        const location = await findWorkLocation(pending.workZip)
        if (location) {
          dispatch({ type: 'PATCH', patch: { commuteMinutes: pending.commuteMinutes } })
          await applyWorkLocation(location)
        }
      }
    })
    // Runs once on load to restore a shared link before any user interaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const pending = pendingRestoreRef.current
    if (!pending || allEntries.length === 0) return

    const zipEntry = pending.zip ? entryByZip.get(pending.zip) : undefined
    const targetState = pending.workZip ? null : pending.state ?? zipEntry?.state ?? null

    if (targetState && selectedState !== targetState) {
      handleStateClick(targetState)
      return
    }
    if (zipEntry) handleZipSelect(zipEntry.lat, zipEntry.lon, zipEntry.zip)
    pendingRestoreRef.current = null
  }, [allEntries, entryByZip, selectedState, handleStateClick, handleZipSelect])

  const getShareUrl = useCallback(() => {
    const view = !searched ? null : selectedZip ? 'zip' : selectedState ? 'state' : 'nationwide'
    return buildShareUrl(window.location.origin, window.location.pathname, {
      income: userInputs.annualIncome,
      filingState: userInputs.residenceState,
      filingStatus: userInputs.filingStatus,
      tenure: userInputs.tenure,
      comfortPct: userInputs.comfortPct,
      downPaymentPct: userInputs.downPaymentPct,
      interestRate: userInputs.interestRate,
      loanTermYears: userInputs.loanTermYears,
      monthlyDebts: userInputs.monthlyDebts,
      workZip: workLocation?.zip ?? null,
      commuteMinutes,
      view,
      state: view ? selectedState : null,
      zip: view === 'zip' ? selectedZip : null,
    })
  }, [userInputs, searched, selectedState, selectedZip, workLocation, commuteMinutes])

  const selectedStateName = selectedState ? expandStateAbbreviation(selectedState) : null
  const selectedStateInfo = selectedState ? stateData.find((s) => s.state === selectedState) : null
  const selectedZipInfo = selectedZip ? entryByZip.get(selectedZip) ?? null : null

  const fitTarget = useMemo<FitTarget | null>(() => {
    if (!commuteActive || !workLocation || !reachable) return null
    const positions: [number, number][] = [[workLocation.lon, workLocation.lat]]
    for (const e of scopeEntries) positions.push([e.lon, e.lat])
    const bounds = boundsOfPositions(positions)
    return bounds ? { key: `${workLocation.zip}-${commuteMinutes}-${reachable.size}`, bounds } : null
  }, [commuteActive, workLocation, reachable, scopeEntries, commuteMinutes])

  const commuteMessage =
    workLocation && commute.status === 'loaded' ? describeCommuteLookup(commute.lookup, workLocation.zip) : null

  const summaryContext = commuteActive ? 'commute' : selectedState ? 'state' : searched ? 'nationwide' : 'none'
  const sectionTitle = commuteActive
    ? 'Commute Zone Housing Data'
    : selectedStateName
      ? `${selectedStateName} Housing Data`
      : 'National Housing Data'

  const showChoropleth = searched && !!stateGeoJson && stateData.length > 0 && !selectedState && !commuteActive
  const stateCardVisible = !!selectedState && !commuteActive

  return (
    <div className="flex h-full bg-white relative overflow-hidden">
      {/* Hamburger Menu Button (mobile only) */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="fixed top-4 right-4 z-[1300] md:hidden bg-white rounded-lg shadow-lg p-2 border border-gray-200"
        aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={sidebarOpen}
      >
        <svg className="w-6 h-6 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          {sidebarOpen ? (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          ) : (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          )}
        </svg>
      </button>

      {/* Backdrop overlay (mobile only, when sidebar open) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-[1100] md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <div
        role="complementary"
        aria-label="Search and filters"
        className={`
          w-full md:w-[360px] md:min-w-[360px] flex flex-col border-r border-gray-200 bg-white overflow-y-auto
          fixed md:relative inset-y-0 left-0 z-[1200] md:z-auto
          transform transition-transform duration-300 ease-in-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        <div className="p-3 md:p-5 space-y-3 md:space-y-5">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-gray-900">AffordZip</h1>
            <p className="text-xs md:text-sm text-gray-500 mt-0.5">Find where your income can buy a home</p>
          </div>

          <SearchBar
            workLocation={workLocation}
            onWorkZipSubmit={handleWorkZipSubmit}
            onWorkZipClear={handleWorkZipClear}
            onIncomeSearch={handleIncomeSearch}
            canSearch={hasIncome}
            disabled={loading}
          />

          {workLocation && (
            <CollapsibleSection title="Commute Filter" summary={<span>{commuteMinutes} min drive from {workLocation.zip}</span>}>
              <Controls
                minutes={commuteMinutes}
                onMinutesChange={(minutes) => dispatch({ type: 'PATCH', patch: { commuteMinutes: minutes } })}
                loading={commute.status === 'loading'}
                message={commuteMessage}
                reachableCount={reachable ? reachable.size : null}
              />
            </CollapsibleSection>
          )}

          <hr className="border-gray-200" />
          <CollapsibleSection
            title="Affordability"
            summary={maxPrice ? <span>Lender max: {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(maxPrice)}</span> : undefined}
          >
            <AffordabilityForm
              inputs={userInputs}
              effectiveInputs={affordability}
              autoStateSource={autoState}
              onChange={setUserInputs}
              onMaxPriceChange={setMaxPrice}
            />
          </CollapsibleSection>

          <CopyLinkButton getUrl={getShareUrl} />

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3"
            >
              {error}
            </div>
          )}

          {stateCardVisible && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-gray-900">{selectedStateName}</div>
                <button
                  onClick={handleBackToStates}
                  className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                >
                  &larr; All states
                </button>
              </div>
              {selectedStateInfo && (
                <div className="text-xs text-gray-500">
                  {selectedStateInfo.affordableCount} affordable + {selectedStateInfo.stretchCount} stretch / {selectedStateInfo.totalZips} total ZIPs
                </div>
              )}
              <div className="text-xs text-gray-500 italic pt-1">
                Gray dashed areas = no housing data available
              </div>
              {zctaLoading && <div className="text-xs text-gray-500 italic">Loading ZIP boundaries...</div>}
              {zctaError && <div className="text-xs text-amber-700 italic">{zctaError}</div>}
            </div>
          )}

          {commuteActive && (zctaLoading || zctaError) && (
            <div className="text-xs italic text-gray-500">
              {zctaLoading ? 'Loading ZIP boundaries...' : zctaError}
            </div>
          )}

          {(housingStats || loading) && (
            <>
              <hr className="border-gray-200" />
              <CollapsibleSection title={sectionTitle} badge={housingStats?.zipCount}>
                <HousingSummary
                  stats={housingStats}
                  loading={loading}
                  affordability={affordability}
                  context={summaryContext}
                  stateName={selectedStateName ?? undefined}
                />

                {(selectedState || commuteActive) && (
                  <div className="flex items-center justify-between mt-3 mb-3 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showUnaffordable}
                        onChange={(e) => dispatch({ type: 'PATCH', patch: { showUnaffordable: e.target.checked } })}
                        className="rounded border-gray-300"
                      />
                      <span className="text-gray-700">Show unaffordable ZIPs</span>
                    </label>
                    <span className="text-gray-500">
                      {showUnaffordable
                        ? `All ${scopeEntries.length} ZIPs shown`
                        : `${filteredEntries.length} shown, ${scopeEntries.length - filteredEntries.length} hidden`}
                    </span>
                  </div>
                )}

                {housingStats && housingStats.entries.length > 0 && (
                  <>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-gray-500">
                        {filteredEntries.length} ZIP{filteredEntries.length !== 1 ? 's' : ''}
                      </span>
                      <button
                        onClick={() => setIsTableModalOpen(true)}
                        className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                        </svg>
                        Expand View
                      </button>
                    </div>

                    <HousingTable
                      entries={filteredEntries}
                      affordability={affordability}
                      onZipClick={handleZipSelect}
                      highlightedZip={highlightedZip}
                      commuteTimes={commuteActive ? commuteTimes : null}
                    />
                  </>
                )}
              </CollapsibleSection>
            </>
          )}
        </div>
      </div>

      {/* Map */}
      <div role="main" aria-label="Interactive map" className="flex-1 w-full relative">
        <MapView
          stateGeoJson={stateGeoJson}
          stateData={stateData}
          showChoropleth={showChoropleth}
          onStateClick={handleStateClick}
          selectedState={selectedState}
          zctaGeoJson={zctaGeoJson}
          zipMarkers={zipMarkers}
          entryByZip={entryByZip}
          reachable={commuteActive ? reachable : null}
          commuteTimes={commuteActive ? commuteTimes : null}
          highlightedZip={highlightedZip}
          onZipClick={handleZipMarkerClick}
          workLocation={workLocation}
          focusZip={focusZip}
          fitTarget={fitTarget}
          affordability={affordability}
        />

        <ZipInfoBox
          entry={selectedZipInfo}
          affordability={affordability}
          onClose={handleCloseZipInfo}
          onSetWorkZip={handleWorkZipSubmit}
          isWorkZip={selectedZipInfo?.zip === workLocation?.zip}
          driveMinutes={commuteActive && selectedZipInfo ? commuteTimes?.[selectedZipInfo.zip] ?? null : null}
        />
      </div>

      <TableModal
        isOpen={isTableModalOpen}
        onClose={() => setIsTableModalOpen(false)}
        entries={filteredEntries}
        affordability={affordability}
        highlightedZip={highlightedZip}
        onZipClick={handleZipSelect}
        commuteTimes={commuteActive ? commuteTimes : null}
      />
    </div>
  )
}
