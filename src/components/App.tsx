import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import MapView, { type FitTarget } from './Map'
import InputsPanel from './InputsPanel'
import MapNotices from './MapNotices'
import ResultsPanel from './ResultsPanel'
import ResultsTable, { listingCount, listingNoun, type ResultsListing } from './ResultsTable'
import StateCard from './StateCard'
import TableModal from './TableModal'
import ThemeToggle from './ThemeToggle'
import ZipInfoBox from './ZipInfoBox'
import { applyShareState, buildShareUrl, decodeShareState, describeShareContents, type ShareState } from '../utils/urlState'
import { readCapturedSearch } from '../utils/capturedSearch'
import { formatCurrency, formatNumber } from '../utils/format'
import { stateName } from '../utils/stateNames'
import { boundsOfPositions, type LngLatBounds } from '../utils/geometry'
import { buildStats, findWorkLocation, getLocalCostTables, loadAllEntries } from '../services/housingData'
import { resolveLocalCosts } from '../services/localCosts'
import ErrorBoundary from './ErrorBoundary'
import { describeCommuteLookup, loadCommuteMeta, lookupCommuteTimes, reachableZips } from '../services/commute'
import { DEFAULT_AFFORDABILITY, describeDti } from '../services/defaults'
import { getHousingBudget } from '../services/budget'
import { getEffectiveMaxPrice } from '../services/mortgage'
import { loadStateOutlines } from '../services/stateOutlines'
import { classifyEntries, createTierClassifier, groupByState, selectScopeCounts, summarizeStates, type TierResult } from '../services/tiers'
import { STATE_CODES, type StateCode } from '../services/tax'
import { appReducer, initialAppState } from '../state/appReducer'
import { useShareRestore } from '../hooks/useShareRestore'
import { useZctaBoundaries } from '../hooks/useZctaBoundaries'
import type { AffordabilityInputs, HousingDataEntry, WorkLocation, ZipMarker } from '../types'

const CONTIGUOUS_US_BOUNDS: LngLatBounds = [[-125, 24], [-66, 50]]

// Context only: ZIPs farther than this from the open area add noise and pull focus from it.
const FIELD_RING_KM = 50
const KM_PER_DEGREE = 111

const NO_TIERS: TierResult = {
  tierByZip: new Map(),
  counts: { total: 0, withData: 0, affordable: 0, stretch: 0, unaffordable: 0 },
}

function asStateCode(code: string | null | undefined): StateCode | null {
  return code && (STATE_CODES as readonly string[]).includes(code) ? (code as StateCode) : null
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  )
}

function AppContent() {
  const [state, dispatch] = useReducer(appReducer, initialAppState)
  const { allEntries, stateGeoJson, zcta, selection, work, showUnaffordable } = state
  const { state: selectedState, zip: selectedZip, highlightedZip, focusZip } = selection
  const searching = state.search.status === 'loading'
  const searched = state.search.status === 'ready'

  const nonce = useRef(0)
  const [initialShare] = useState(() => decodeShareState(readCapturedSearch(), DEFAULT_AFFORDABILITY))
  const [userInputs, setUserInputs] = useState<AffordabilityInputs>(() => applyShareState(DEFAULT_AFFORDABILITY, initialShare))
  const [currentZip, setCurrentZip] = useState<string | null>(initialShare.currentZip)
  const [commuteAvailable, setCommuteAvailable] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)

  const changeInputs = useCallback((patch: Partial<AffordabilityInputs>) => setUserInputs((prev) => ({ ...prev, ...patch })), [])

  const hasIncome = userInputs.annualIncome !== null && userInputs.annualIncome > 0
  const workLocation = work.location
  // Tax residence is where the user lives, so neither the work ZIP nor a view that only shows the work state may set it.
  const autoState = selection.stateIsWorkFallback ? null : asStateCode(selectedState)

  const formInputs = useMemo<AffordabilityInputs>(
    () => ({ ...userInputs, residenceState: userInputs.residenceState ?? autoState }),
    [userInputs, autoState],
  )

  // Everything below recomputes per ZIP, so it follows the inputs one render behind while they are being edited.
  const settledInputs = useDeferredValue(userInputs)
  const settledMinutes = useDeferredValue(work.minutes)
  const settledHasIncome = settledInputs.annualIncome !== null && settledInputs.annualIncome > 0

  // The nationwide choropleth must not change when a state is opened, so it ignores the selected state.
  const nationwideInputs = settledInputs
  const affordability = useMemo<AffordabilityInputs>(
    () => (settledInputs.residenceState || !autoState ? settledInputs : { ...settledInputs, residenceState: autoState }),
    [settledInputs, autoState],
  )

  const entryByZip = useMemo(() => new Map(allEntries.map((e) => [e.zip, e])), [allEntries])
  const entriesByState = useMemo(() => groupByState(allEntries), [allEntries])

  const commuteTimes =
    work.commute.status === 'loaded' && work.commute.lookup.status === 'ready' ? work.commute.lookup.times : null
  const commuteActive = workLocation !== null && commuteTimes !== null
  const reachable = useMemo(
    () => (commuteTimes ? reachableZips(commuteTimes, settledMinutes) : null),
    [commuteTimes, settledMinutes],
  )

  const scopeEntries = useMemo<HousingDataEntry[]>(() => {
    if (reachable) return allEntries.filter((e) => reachable.has(e.zip))
    if (selectedState) return entriesByState.get(selectedState) ?? []
    return allEntries
  }, [allEntries, entriesByState, reachable, selectedState])

  const nationwideTiers = useMemo(
    () => (settledHasIncome ? classifyEntries(allEntries, nationwideInputs) : NO_TIERS),
    [allEntries, nationwideInputs, settledHasIncome],
  )
  const scopeTiers = useMemo(() => {
    if (!settledHasIncome) return NO_TIERS
    if (scopeEntries === allEntries && affordability === nationwideInputs) return nationwideTiers
    return classifyEntries(scopeEntries, affordability)
  }, [settledHasIncome, scopeEntries, allEntries, affordability, nationwideInputs, nationwideTiers])

  const stateData = useMemo(
    () => (settledHasIncome ? summarizeStates(entriesByState, nationwideTiers.tierByZip) : []),
    [settledHasIncome, entriesByState, nationwideTiers],
  )

  const housingStats = useMemo(() => (searched ? buildStats(scopeEntries) : null), [searched, scopeEntries])
  const counts = settledHasIncome && searched ? scopeTiers.counts : null

  const zipMarkers = useMemo<ZipMarker[]>(() => {
    if (!settledHasIncome || (!selectedState && !commuteActive)) return []
    const markers: ZipMarker[] = []
    for (const e of scopeEntries) {
      const tier = scopeTiers.tierByZip.get(e.zip)
      if (!tier || tier === 'unknown') continue
      if (!showUnaffordable && tier === 'unaffordable') continue
      markers.push({ lat: e.lat, lon: e.lon, zip: e.zip, tier })
    }
    return markers
  }, [settledHasIncome, selectedState, commuteActive, scopeEntries, scopeTiers, showUnaffordable])

  const visibleEntries = useMemo(() => {
    if (showUnaffordable || !settledHasIncome) return scopeEntries
    return scopeEntries.filter((e) => {
      const tier = scopeTiers.tierByZip.get(e.zip)
      return tier === 'affordable' || tier === 'stretch'
    })
  }, [scopeEntries, scopeTiers, showUnaffordable, settledHasIncome])

  useEffect(() => {
    let cancelled = false
    void loadCommuteMeta().then((meta) => {
      if (!cancelled) setCommuteAvailable(meta !== null)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const costTables = useMemo(() => (searched ? getLocalCostTables() : undefined), [searched])
  const localView = useMemo(
    () => resolveLocalCosts({ state: formInputs.residenceState ?? selectedState ?? workLocation?.state ?? undefined }, costTables),
    [formInputs.residenceState, selectedState, workLocation, costTables],
  )
  const pinnedEntry = currentZip ? entryByZip.get(currentZip) ?? null : null
  const listedEntries = useMemo(
    () => (pinnedEntry && !visibleEntries.includes(pinnedEntry) ? [pinnedEntry, ...visibleEntries] : visibleEntries),
    [pinnedEntry, visibleEntries],
  )
  const listedTiers = useMemo(() => {
    if (!pinnedEntry || scopeTiers.tierByZip.has(pinnedEntry.zip) || !settledHasIncome) return scopeTiers.tierByZip
    return new Map(scopeTiers.tierByZip).set(pinnedEntry.zip, createTierClassifier(affordability)(pinnedEntry))
  }, [pinnedEntry, scopeTiers, settledHasIncome, affordability])
  const scopeCounts = useMemo(() => selectScopeCounts(scopeEntries, scopeTiers, visibleEntries), [scopeEntries, scopeTiers, visibleEntries])

  const maxPrice = useMemo(() => (hasIncome ? getEffectiveMaxPrice(formInputs, localView) : null), [hasIncome, formInputs, localView])
  const budgetSummary = useMemo(() => {
    const budget = hasIncome ? getHousingBudget(formInputs) : null
    if (!budget) return null
    if (userInputs.tenure === 'rent') return `Max rent: ${formatCurrency(budget.lenderMaxMonthly)}/mo`
    return maxPrice ? `Lender max (${describeDti(userInputs)}): ${formatCurrency(maxPrice)}` : null
  }, [hasIncome, formInputs, userInputs.tenure, maxPrice])

  const nextNonce = useCallback(() => ++nonce.current, [])
  const searchRef = useRef<Promise<void> | null>(null)

  const ensureSearch = useCallback(() => {
    searchRef.current ??= (async () => {
      dispatch({ type: 'SEARCH_STARTED' })
      try {
        const [entries, outlines] = await Promise.all([loadAllEntries(), loadStateOutlines()])
        dispatch({ type: 'SEARCH_SUCCEEDED', allEntries: entries, stateGeoJson: outlines })
      } catch (err) {
        searchRef.current = null
        dispatch({ type: 'SEARCH_FAILED', message: err instanceof Error ? err.message : 'Search failed' })
      }
    })()
    return searchRef.current
  }, [])

  useEffect(() => {
    void ensureSearch()
  }, [ensureSearch])

  const handleIncomeSearch = useCallback(() => {
    setSheetOpen(false)
    if (searchRef.current === null) void ensureSearch()
    else dispatch({ type: 'BACK_TO_STATES' })
  }, [ensureSearch])

  const workZipRef = useRef<string | null>(null)

  const applyWorkLocation = useCallback(
    async (location: WorkLocation) => {
      workZipRef.current = location.zip
      dispatch({ type: 'SET_WORK_LOCATION', location })
      await ensureSearch()
      const lookup = await lookupCommuteTimes(location.zip)
      if (workZipRef.current === location.zip) {
        dispatch({ type: 'COMMUTE_LOADED', zip: location.zip, lookup, nonce: nextNonce() })
      }
    },
    [ensureSearch, nextNonce],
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

  const handleStateClick = useCallback((stateCode: string) => dispatch({ type: 'SELECT_STATE', stateCode }), [])
  const handleBackToStates = useCallback(() => dispatch({ type: 'BACK_TO_STATES' }), [])
  const handleZipMarkerClick = useCallback((zip: string) => dispatch({ type: 'CLICK_ZIP_MARKER', zip }), [])
  const handleCloseZipInfo = useCallback(() => dispatch({ type: 'CLOSE_ZIP_INFO' }), [])
  const handleCommuteMinutes = useCallback((minutes: number) => dispatch({ type: 'SET_COMMUTE_MINUTES', minutes }), [])
  const handleShowUnaffordable = useCallback((value: boolean) => dispatch({ type: 'SET_SHOW_UNAFFORDABLE', value }), [])

  const handleZipSelect = useCallback(
    (lat: number, lon: number, zip: string) => {
      dispatch({ type: 'SELECT_ZIP', lat, lon, zip, nonce: nextNonce() })
      setSheetOpen(false)
    },
    [nextNonce],
  )

  const restoreZip = useCallback((e: HousingDataEntry) => handleZipSelect(e.lat, e.lon, e.zip), [handleZipSelect])
  const restoreWorkZip = useCallback((zip: string) => handleWorkZipSubmit(zip), [handleWorkZipSubmit])

  useShareRestore({
    share: initialShare,
    entriesReady: allEntries.length > 0,
    entryByZip,
    selectedState,
    onSelectState: handleStateClick,
    onSelectZip: restoreZip,
    onCommuteMinutes: handleCommuteMinutes,
    onWorkZip: restoreWorkZip,
  })

  const neededStatesKey = useMemo(() => {
    if (!reachable) return selectedState ?? ''
    const states = new Set<string>()
    if (workLocation?.state) states.add(workLocation.state)
    for (const e of scopeEntries) if (e.state) states.add(e.state)
    return [...states].sort().join(',')
  }, [reachable, scopeEntries, workLocation, selectedState])

  useZctaBoundaries(neededStatesKey, dispatch)

  const getShare = useCallback(() => {
    const view = !searched ? null : selectedZip ? 'zip' : selectedState ? 'state' : 'nationwide'
    const shareState: ShareState = {
      income: userInputs.annualIncome,
      filingState: userInputs.residenceState,
      filingStatus: userInputs.filingStatus,
      tenure: userInputs.tenure,
      comfortPct: userInputs.comfortPct,
      cash: userInputs.cashForDownPayment,
      assumedDownPct: userInputs.assumedDownPct,
      closingCostPct: userInputs.closingCostPct,
      interestRate: userInputs.interestRate,
      loanTermYears: userInputs.loanTermYears,
      monthlyDebts: userInputs.monthlyDebts,
      currentRent: userInputs.currentRent,
      frontDtiPct: userInputs.frontDtiPct,
      backDtiPct: userInputs.backDtiPct,
      currentZip,
      workZip: workLocation?.zip ?? null,
      commuteMinutes: work.minutes,
      view,
      state: view ? selectedState : null,
      zip: view === 'zip' ? selectedZip : null,
    }
    return {
      url: buildShareUrl(window.location.origin, window.location.pathname, shareState),
      summary: describeShareContents(shareState),
    }
  }, [userInputs, searched, selectedState, selectedZip, workLocation, work.minutes, currentZip])

  const selectedStateName = selectedState ? stateName(selectedState) : null
  const selectedZipInfo = selectedZip ? entryByZip.get(selectedZip) ?? null : null

  const nationView = searched && !selectedState && !commuteActive
  const [nationVisits, setNationVisits] = useState(0)
  const wasNationView = useRef(false)
  useEffect(() => {
    if (nationView && !wasNationView.current) setNationVisits((n) => n + 1)
    wasNationView.current = nationView
  }, [nationView])

  const fieldActive = searched && !nationView
  const fieldTiers = useMemo(() => {
    if (!fieldActive || !settledHasIncome) return NO_TIERS.tierByZip
    return affordability === nationwideInputs ? nationwideTiers.tierByZip : classifyEntries(allEntries, affordability).tierByZip
  }, [fieldActive, settledHasIncome, affordability, nationwideInputs, nationwideTiers, allEntries])
  const fieldEntries = useMemo<HousingDataEntry[]>(() => {
    if (!fieldActive) return []
    const bounds = boundsOfPositions(scopeEntries.map((e): [number, number] => [e.lon, e.lat]))
    if (!bounds) return []
    const [[minLon, minLat], [maxLon, maxLat]] = bounds
    const latPad = FIELD_RING_KM / KM_PER_DEGREE
    const lonPad = latPad / Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
    return allEntries.filter(
      (e) => e.lat >= minLat - latPad && e.lat <= maxLat + latPad && e.lon >= minLon - lonPad && e.lon <= maxLon + lonPad,
    )
  }, [fieldActive, scopeEntries, allEntries])
  const fieldScope = useMemo(
    () => (fieldActive ? new Set(scopeEntries.map((e) => e.zip)) : null),
    [fieldActive, scopeEntries],
  )

  const fitTarget = useMemo<FitTarget | null>(() => {
    if (commuteActive && workLocation && reachable) {
      const positions: [number, number][] = [[workLocation.lon, workLocation.lat]]
      for (const e of scopeEntries) positions.push([e.lon, e.lat])
      const bounds = boundsOfPositions(positions)
      return bounds ? { key: `${workLocation.zip}-${settledMinutes}-${reachable.size}`, bounds } : null
    }
    // The initial camera is not tuned for the sidebar, and returning from a state must zoom out again.
    if (nationView && nationVisits > 0) return { key: `nation-${nationVisits}`, bounds: CONTIGUOUS_US_BOUNDS }
    return null
  }, [commuteActive, workLocation, reachable, scopeEntries, settledMinutes, nationView, nationVisits])

  const commuteMessage =
    workLocation && work.commute.status === 'loaded' ? describeCommuteLookup(work.commute.lookup, workLocation.zip) : null

  const context = commuteActive ? 'commute' : selectedState ? 'state' : searched ? 'nationwide' : 'none'
  const sectionTitle = commuteActive
    ? 'Commute Zone Housing Data'
    : selectedStateName
      ? `${selectedStateName} Housing Data`
      : 'National Housing Data'

  const showChoropleth = searched && !!stateGeoJson && stateData.length > 0 && !selectedState && !commuteActive
  const stateCardVisible = !!selectedState && !commuteActive
  const showStateRanking = nationView

  const listing = useMemo<ResultsListing>(
    () =>
      showStateRanking
        ? { kind: 'states', states: stateData, tenure: settledInputs.tenure, onStateClick: handleStateClick }
        : {
            kind: 'zips',
            entries: listedEntries,
            count: scopeCounts.listed,
            tierByZip: listedTiers,
            highlightedZip,
            commuteTimes: commuteActive ? commuteTimes : null,
            onZipClick: handleZipSelect,
            pinnedZip: pinnedEntry?.zip ?? null,
          },
    [showStateRanking, stateData, settledInputs.tenure, handleStateClick, listedEntries, listedTiers, highlightedZip, commuteActive, commuteTimes, handleZipSelect, pinnedEntry, scopeCounts],
  )

  const mapMessage = useMemo(() => {
    if (!searched) return null
    if (!hasIncome) return 'Enter your annual income to see which ZIPs fit your budget.'
    if (commuteActive && scopeEntries.length === 0) return `No ZIPs are within a ${settledMinutes} minute drive. Try a longer drive time.`
    if (counts && counts.withData > 0 && counts.affordable + counts.stretch === 0) {
      return 'No ZIPs fit this budget. Try a higher income or a larger comfortable budget share.'
    }
    return null
  }, [searched, hasIncome, commuteActive, scopeEntries.length, settledMinutes, counts])

  const resultsVisible = searched || searching
  const filtersLabel = hasIncome ? `${formatCurrency(userInputs.annualIncome ?? 0)} income` : 'Set your income'

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-white md:flex-row">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 bg-white px-3 py-2 md:hidden">
        <div className="min-w-0">
          <div className="text-base font-bold leading-tight text-gray-900">AffordZip</div>
          <div className="truncate text-xs text-gray-600">Find ZIPs that fit your income</div>
        </div>
        <ThemeToggle />
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-label="Open filters"
          aria-expanded={sheetOpen}
          className="shrink-0 rounded-full bg-blue-600 px-4 py-2 text-sm font-medium text-on-accent shadow-sm hover:bg-accent-hover"
        >
          {filtersLabel}
        </button>
      </header>

      {sheetOpen && <div className="fixed inset-0 z-[1100] bg-black/40 md:hidden" onClick={() => setSheetOpen(false)} aria-hidden="true" />}

      <div
        role="complementary"
        aria-label="Search and filters"
        className={`fixed inset-x-0 bottom-0 z-[1200] flex h-[82dvh] flex-col overflow-hidden rounded-t-2xl border-t border-gray-200 bg-white shadow-2xl
          transition-transform duration-300 ease-in-out motion-reduce:transition-none
          md:relative md:inset-auto md:z-auto md:h-auto md:w-[360px] md:min-w-[360px] md:translate-y-0 md:rounded-none md:border-r md:border-t-0 md:shadow-none
          ${sheetOpen ? 'translate-y-0' : 'translate-y-full'}`}
      >
        <div className="relative flex shrink-0 items-center justify-between border-b border-gray-100 px-4 py-2 md:hidden">
          <div className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-gray-300" aria-hidden="true" />
          <h2 className="pt-2 text-sm font-semibold text-gray-900">Filters and results</h2>
          <button
            type="button"
            onClick={() => setSheetOpen(false)}
            aria-label="Close filters"
            className="mt-2 rounded-full px-3 py-1 text-sm font-medium text-blue-700 hover:bg-blue-50"
          >
            Done
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
          <div className="hidden md:block">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-xl font-bold text-gray-900">AffordZip</h1>
              <ThemeToggle />
            </div>
            <p className="mt-0.5 text-sm text-gray-600">Enter your income to see which ZIPs fit your budget.</p>
          </div>

          {stateCardVisible && selectedStateName && (
            <StateCard
              name={selectedStateName}
              counts={counts}
              tenure={settledInputs.tenure}
              loadingBoundaries={zcta.loading}
              boundaryError={zcta.error}
            />
          )}

          <InputsPanel
            userInputs={userInputs}
            formInputs={formInputs}
            autoStateSource={autoState}
            maxPrice={maxPrice}
            budgetSummary={budgetSummary}
            onInputsChange={changeInputs}
            searching={searching}
            onSearch={handleIncomeSearch}
            workLocation={workLocation}
            onWorkZipSubmit={handleWorkZipSubmit}
            onWorkZipClear={handleWorkZipClear}
            commuteMinutes={work.minutes}
            onCommuteMinutes={handleCommuteMinutes}
            commuteLoading={work.commute.status === 'loading'}
            commuteMessage={commuteMessage}
            reachableCount={reachable ? scopeCounts.inArea : null}
            getShare={getShare}
            local={localView}
            commuteAvailable={commuteAvailable}
            currentZip={currentZip}
            onCurrentZip={setCurrentZip}
          />

          {state.search.error && (
            <div role="alert" aria-live="assertive" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {state.search.error}
            </div>
          )}

          {commuteActive && (zcta.loading || zcta.error) && (
            <div className="text-xs italic text-gray-500">{zcta.loading ? 'Loading ZIP boundaries...' : zcta.error}</div>
          )}

          {resultsVisible && (
            <>
              <hr className="border-gray-200" />
              <ResultsPanel
                title={sectionTitle}
                stats={housingStats}
                counts={counts}
                loading={searching}
                affordability={affordability}
                context={context}
                stateName={selectedStateName ?? undefined}
                local={localView}
                listing={listing}
                showUnaffordableToggle={!!selectedState || commuteActive}
                showUnaffordable={showUnaffordable}
                onShowUnaffordable={handleShowUnaffordable}
                onExpand={() => {
                  setSheetOpen(false)
                  setTableOpen(true)
                }}
              />
            </>
          )}
        </div>
      </div>

      <div role="main" aria-label="Interactive map" className="relative min-h-0 w-full flex-1">
        <MapView
          stateGeoJson={stateGeoJson}
          stateData={stateData}
          showChoropleth={showChoropleth}
          onStateClick={handleStateClick}
          selectedState={selectedState}
          zctaGeoJson={zcta.geoJson}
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
          tenure={affordability.tenure}
          suppressPopup={selectedZipInfo !== null}
          fieldEntries={fieldEntries}
          fieldTiers={fieldTiers}
          fieldActive={fieldActive}
          fieldScope={fieldScope}
        />

        <MapNotices stateName={stateCardVisible ? selectedStateName : null} onBackToStates={handleBackToStates} message={mapMessage} />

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
        isOpen={tableOpen}
        onClose={() => setTableOpen(false)}
        title={`${sectionTitle} - Full View (${formatNumber(listingCount(listing))} ${listingNoun(listing)})`}
      >
        <ResultsTable listing={listing} full={{ affordability, onPick: () => setTableOpen(false) }} />
      </TableModal>
    </div>
  )
}
