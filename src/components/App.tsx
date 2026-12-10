import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import MapView, { type FitTarget } from './Map'
import MapLegend from './MapLegend'
import MapNotices from './MapNotices'
import ResultsTable, { listingCount, listingNoun, type ResultsListing } from './ResultsTable'
import TableModal from './TableModal'
import ThemeButton from './ThemeButton'
import CopyLinkButton from './CopyLinkButton'
import ErrorBoundary from './ErrorBoundary'
import AreaPanel, { type AreaTab } from './panels/AreaPanel'
import YouPanel, { GuidedSetupButton, RedoGuidedSetupLink, TakeHomeCard } from './panels/YouPanel'
import ZipDetail from './panels/ZipDetail'
import BottomSheet, { type BottomSheetHandle, type Snap } from './layout/BottomSheet'
import { TabList, TabPanel, type TabDef } from './layout/Tabs'
import TopBar, { ShareButton, Stepper, type StepId, type StepState } from './layout/TopBar'
import ZipSearch from './layout/ZipSearch'
import { defaultOnboardingSlot } from './onboarding/defaultSlot'
import { resolveTaxState } from '../services/taxState'
import { computeStanding, isOnboardingDone, shouldShowOnboarding } from '../services/onboarding'
import type { OnboardingAction, OnboardingResult } from './onboarding/Onboarding'
import type { AppProps } from './onboardingSlot'
import { applyShareState, buildShareUrl, decodeShareState, describeShareContents, encodeShareState, type ShareState } from '../utils/urlState'
import { standingLocalCosts } from './onboarding/standingLocal'
import { readSessionInputs, saveSessionInputs } from '../utils/sessionInputs'
import { escapeOwnedElsewhere } from '../utils/escapeOwner'
import { readCapturedSearch, reloadOnShareLink } from '../utils/capturedSearch'
import { useDataRetry } from '../hooks/useDataRetry'
import { formatCurrency, formatNumber } from '../utils/format'
import { isTextEntry, trackInputModality } from '../utils/dom'
import { stateName } from '../utils/stateNames'
import { boundsOfPositions, type LngLatBounds } from '../utils/geometry'
import { findWorkLocation, housingStore, joinNames, requestNational, requestSearch, requestStates, requestTiers, stateKey } from '../services/housingData'
import { computeAreaStats } from '../shared/housingStats'
import { resolveLocalCosts } from '../services/localCosts'
import { describeCommuteLookup, loadCommuteMeta, lookupCommuteTimes, MAX_COMMUTE_MINUTES, reachableZips } from '../services/commute'
import { driveEstimates, estimatedTimes, lookupRushHour, maxDriveMinutes } from '../services/rushHour'
import { useRushHourEstimate } from '../hooks/useRushHourEstimate'
import { DEFAULT_AFFORDABILITY } from '../services/defaults'
import { BUNDLED_MORTGAGE_RATE, marketRateFor } from '../services/mortgageRate'
import { useMortgageRate } from '../hooks/useMortgageRate'
import { getHousingBudget } from '../services/budget'
import { getEffectiveMaxPrice } from '../services/mortgage'
import { loadStateOutlines } from '../services/stateOutlines'
import { classifyEntries, createTierClassifier, groupByState, selectScopeCounts, summarizeStates, type TierResult } from '../services/tiers'
import { describeVerdict } from '../services/verdict'
import { STATE_CODES, type StateCode } from '../services/tax'
import { appReducer, initialAppState } from '../state/appReducer'
import { useShareRestore } from '../hooks/useShareRestore'
import { useHistoryNav } from '../hooks/useHistoryNav'
import type { NavSnapshot } from '../utils/navHistory'
import { useZctaBoundaries } from '../hooks/useZctaBoundaries'
import { useFirstInteraction } from '../hooks/useFirstInteraction'
import { useLayoutMode, useSideDockedSheet } from '../hooks/useLayoutMode'
import { deriveMapView } from '../map/types'
import { FOOTER_LINKS, SITE } from '../data/site'
import { formatAttribution } from '../data/attribution'
import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry, HousingStats, SearchEntry, TierEntry, WorkLocation, ZipMarker } from '../types'

const CONTIGUOUS_US_BOUNDS: LngLatBounds = [[-125, 24], [-66, 50]]

// Context only: ZIPs farther than this from the open area add noise and pull focus from it.
const FIELD_RING_KM = 50
const KM_PER_DEGREE = 111
const PEEK_INSET_PX = 80
const DRAWER_WIDTH_PX = 360
const DOCKED_SHEET_WIDTH_PX = 384
const DOCKED_SHEET_MAX_SHARE = 0.55
const MAX_COMPARED = 4
const TIERS_FALLBACK_MS = 3000

const requestSearchIndex = () => {
  void requestSearch()
}

const requestOnboardingEntries = () => {
  void requestTiers()
  void requestSearch()
}

const NO_ENTRIES: HousingDataEntry[] = []
const NO_TIER_ENTRIES: readonly TierEntry[] = []

const NO_TIERS: TierResult = {
  tierByZip: new Map(),
  counts: { total: 0, withData: 0, affordable: 0, stretch: 0, unaffordable: 0, thin: 0, thinFit: 0 },
}

type SheetTab = 'you' | 'areas' | 'options'
const SHEET_TABS: readonly TabDef<SheetTab>[] = [
  { id: 'you', label: 'You' },
  { id: 'areas', label: 'Areas' },
  { id: 'options', label: 'Options' },
]
/** The card's Back button names the tab it returns to exactly as that tab is labelled. */
const SHEET_TAB_NAME: Record<SheetTab, string> = { you: 'You', areas: 'Areas', options: 'Options' }
const AREA_TAB_NAME: Record<AreaTab, string> = { summary: 'Summary', zips: 'ZIPs', compare: 'Compare' }

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function safeSessionStorage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

// The share link is taken out of the address bar as soon as the page opens, so a reload has only this tab's stored inputs to go on.
function startingInputs(): string {
  return readCapturedSearch() || readSessionInputs(safeSessionStorage()) || ''
}

const PUERTO_RICO_TAX_NOTE = 'Puerto Rico income tax is not modeled: take-home shows federal and payroll tax only.'

function asStateCode(code: string | null | undefined): StateCode | null {
  return code && (STATE_CODES as readonly string[]).includes(code) ? (code as StateCode) : null
}

const DATA_FAILED_VERDICT = {
  short: 'Housing data could not be loaded',
  compact: 'Housing data could not be loaded',
  headline: 'Housing data could not be loaded',
  fit: 0,
}
const COMMUTE_META_RETRY_MS = [4000, 12000]
const SHEET_SETTLE_MS = 350

export default function App(props: AppProps) {
  return (
    <ErrorBoundary>
      <AppContent {...props} />
    </ErrorBoundary>
  )
}

function AppContent({ onboarding = defaultOnboardingSlot }: AppProps) {
  const [state, dispatch] = useReducer(appReducer, initialAppState)
  const { stateGeoJson, zcta, selection, work, showUnaffordable } = state
  const { state: selectedState, zip: selectedZip, highlightedZip, focusZip } = selection
  const mode = useLayoutMode()
  const housing = useSyncExternalStore(housingStore.subscribe, housingStore.getSnapshot)
  const { national, tiers, search: searchIndex, shards, failed } = housing

  const nonce = useRef(0)
  const [startingDefaults] = useState(() => ({ ...DEFAULT_AFFORDABILITY, interestRate: marketRateFor(BUNDLED_MORTGAGE_RATE, DEFAULT_AFFORDABILITY.loanTermYears) }))
  const [initialShare] = useState(() => decodeShareState(startingInputs(), startingDefaults))
  const [userInputs, setUserInputs] = useState<AffordabilityInputs>(() => applyShareState(startingDefaults, initialShare))
  // The rate follows the weekly survey until the visitor sets one, or arrives with one in a link or this tab's stored inputs.
  const rateFollowsMarket = useRef(!new URLSearchParams(startingInputs()).has('rate'))
  const marketRate = useMortgageRate()
  const [currentZip, setCurrentZip] = useState<string | null>(initialShare.currentZip)
  const [commuteAvailable, setCommuteAvailable] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [areaTab, setAreaTab] = useState<AreaTab>('summary')
  const [snap, setSnap] = useState<Snap>('peek')
  const [sheetTab, setSheetTab] = useState<SheetTab>('you')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [compareZips, setCompareZips] = useState<string[]>(() => initialShare.compare ?? [])
  const [onboardingOpen, setOnboardingOpen] = useState(() => shouldShowOnboarding({ search: readCapturedSearch() }, safeLocalStorage()))
  const [onboardingStage, setOnboardingStage] = useState<StepId | null>(null)
  const [onboardingDone, setOnboardingDone] = useState(() => isOnboardingDone(safeLocalStorage()))
  useEffect(() => {
    // The dialog records completion when it closes, so reading storage then picks up a finish or skip in this session.
    if (!onboardingOpen) setOnboardingDone(isOnboardingDone(safeLocalStorage()))
  }, [onboardingOpen])
  const sheetRef = useRef<BottomSheetHandle>(null)
  const mainRef = useRef<HTMLElement>(null)
  const areaHeadingRef = useRef<HTMLHeadingElement>(null)
  const narrow = mode === 'narrow'
  const medium = mode === 'medium'
  const docked = useSideDockedSheet() && narrow
  const resultsButtonRef = useRef<HTMLButtonElement>(null)

  const changeInputs = useCallback((patch: Partial<AffordabilityInputs>) => {
    if ('interestRate' in patch) rateFollowsMarket.current = false
    setUserInputs((prev) => ({ ...prev, ...patch }))
  }, [])
  useEffect(() => {
    if (!rateFollowsMarket.current) return
    const interestRate = marketRateFor(marketRate, userInputs.loanTermYears)
    setUserInputs((prev) => (prev.interestRate === interestRate ? prev : { ...prev, interestRate }))
  }, [marketRate, userInputs.loanTermYears])

  const hasIncome = userInputs.annualIncome !== null && userInputs.annualIncome > 0
  const workLocation = work.location
  // Entries exist only for states that have been opened, so nothing below may treat this as the whole country.
  const loadedEntries = useMemo(() => [...shards.values()].flat(), [shards])
  const entryByZip = useMemo(() => new Map(loadedEntries.map((e) => [e.zip, e])), [loadedEntries])
  // The home ZIP decides which local income tax applies; without one only the state-level note can be shown.
  const homeLocalTax = currentZip ? entryByZip.get(currentZip)?.localTax ?? null : null

  // Tax residence is where the user lives; the work ZIP's state is only the last resort, so a commuter still gets a state tax.
  const taxState = useMemo(
    () => resolveTaxState({
      chosen: userInputs.residenceState,
      currentZipState: asStateCode(currentZip ? national?.router.stateOf(currentZip) : null),
      viewedState: selection.stateIsWorkFallback ? null : asStateCode(selectedState),
      workZipState: asStateCode(workLocation?.state),
    }),
    [userInputs.residenceState, currentZip, national, selection.stateIsWorkFallback, selectedState, workLocation],
  )
  const autoState = taxState?.state ?? null
  const taxNote = !taxState && selectedState === 'PR' ? PUERTO_RICO_TAX_NOTE : null

  const formInputs = useMemo<AffordabilityInputs>(
    () => ({ ...userInputs, residenceState: userInputs.residenceState ?? autoState, residenceLocalTax: homeLocalTax }),
    [userInputs, autoState, homeLocalTax],
  )

  // Everything below recomputes per ZIP, so it follows the inputs one render behind while they are being edited.
  const settledInputs = useDeferredValue(userInputs)
  const settledHasIncome = settledInputs.annualIncome !== null && settledInputs.annualIncome > 0

  // The nationwide choropleth must not change when a state is opened, so it ignores the selected state.
  const nationwideInputs = settledInputs
  const affordability = useMemo<AffordabilityInputs>(
    () => ({ ...settledInputs, residenceState: settledInputs.residenceState ?? autoState, residenceLocalTax: homeLocalTax }),
    [settledInputs, autoState, homeLocalTax],
  )

  const settledStates = useMemo(() => {
    const codes = new Set(shards.keys())
    for (const key of failed) if (key.startsWith('state:')) codes.add(key.slice('state:'.length))
    return codes
  }, [shards, failed])
  const stateOfZip = useCallback((zip: string) => national?.router.stateOf(zip) ?? null, [national])

  const routeTimes =
    work.commute.status === 'loaded' && work.commute.lookup.status === 'ready' ? work.commute.lookup.times : null
  const rushState = useRushHourEstimate(workLocation?.zip ?? null)
  const areaIndex = rushState.status === 'ready' ? rushState.estimate.tti : null
  const rushApplied = work.rushHour && rushState.status === 'ready'
  // Rush hour waits for the index so the times do not show off-peak first; an index that cannot load falls back to off-peak.
  const rushPending = work.rushHour && rushState.status === 'loading'
  // The precomputed route times reach 85 minutes so that 60 minutes of either estimate stays in range.
  const commuteTimes = useMemo(
    () => (routeTimes && !rushPending ? estimatedTimes(routeTimes, rushApplied, areaIndex) : null),
    [routeTimes, rushPending, rushApplied, areaIndex],
  )
  const driveCap = rushPending || rushState.status === 'off' ? MAX_COMMUTE_MINUTES : maxDriveMinutes(rushApplied, areaIndex)
  const driveMinutes = Math.min(work.minutes, driveCap)
  const settledMinutes = useDeferredValue(driveMinutes)
  const commuteActive = workLocation !== null && commuteTimes !== null
  const reachable = useMemo(
    () => (commuteTimes ? reachableZips(commuteTimes, settledMinutes) : null),
    [commuteTimes, settledMinutes],
  )

  const nationScope = !selectedState && !reachable
  const commuteStates = useMemo(() => {
    if (!reachable || !national) return []
    const codes = new Set<string>()
    for (const zip of reachable) {
      const code = national.router.stateOf(zip)
      if (code) codes.add(code)
    }
    return [...codes].sort()
  }, [reachable, national])
  const scopeStates = useMemo(() => (reachable ? commuteStates : selectedState ? [selectedState] : []), [reachable, commuteStates, selectedState])
  const scopeStatesKey = scopeStates.join(',')

  const scopeEntries = useMemo<HousingDataEntry[]>(() => {
    if (reachable) return loadedEntries.filter((e) => reachable.has(e.zip))
    if (selectedState) return shards.get(selectedState) ?? NO_ENTRIES
    return NO_ENTRIES
  }, [loadedEntries, shards, reachable, selectedState])

  // The national numbers need every state's tier inputs, and an area needs its own state files; until they are in, a loading state stands in for counts.
  // A commute area can span several states; one that failed to load is named in a notice while the others still count.
  const failedScopeStates = useMemo(() => scopeStates.filter((code) => failed.has(stateKey(code))), [scopeStates, failed])
  const scopePartial = failedScopeStates.length > 0 && failedScopeStates.length < scopeStates.length
  const scopeFailed = (failedScopeStates.length > 0 && !scopePartial) || (nationScope && settledHasIncome && failed.has('tiers'))
  const dataFailed = failed.has('national') || scopeFailed
  const scopeReady = nationScope ? !settledHasIncome || tiers !== null : scopeStates.every((code) => settledStates.has(code))
  const searched = national !== null && scopeReady && !dataFailed
  const searching = !searched && !dataFailed

  // Classifying every ZIP in the country takes tens of milliseconds, so an area view leaves it until the visitor goes back to the nation.
  const nationwideTiers = useMemo(
    () => (nationScope && settledHasIncome && tiers ? classifyEntries(tiers, nationwideInputs) : NO_TIERS),
    [nationScope, tiers, nationwideInputs, settledHasIncome],
  )
  const scopeTiers = useMemo(() => {
    if (!settledHasIncome) return NO_TIERS
    if (nationScope) return nationwideTiers
    return classifyEntries(scopeEntries, affordability)
  }, [settledHasIncome, nationScope, scopeEntries, affordability, nationwideTiers])

  const entriesByState = useMemo(() => groupByState(nationScope ? (tiers ?? NO_TIER_ENTRIES) : NO_TIER_ENTRIES), [nationScope, tiers])
  const stateData = useMemo(
    () => (nationScope && settledHasIncome && tiers ? summarizeStates(entriesByState, nationwideTiers.tierByZip) : []),
    [nationScope, settledHasIncome, tiers, entriesByState, nationwideTiers],
  )

  const housingStats = useMemo<HousingStats | null>(() => {
    if (!searched || !national) return null
    return { ...(nationScope ? national.stats : computeAreaStats(scopeEntries)), meta: national.meta }
  }, [searched, national, nationScope, scopeEntries])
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

  useEffect(() => reloadOnShareLink(), [])
  useEffect(() => {
    // The guide used to sit below the map at /#guide; a fragment is never sent to the server, so old links are redirected here.
    if (window.location.hash === '#guide') window.location.replace('/guide')
  }, [])
  const retryData = useDataRetry(failed)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const ask = (delays: number[]) => {
      void loadCommuteMeta().then((meta) => {
        if (cancelled) return
        setCommuteAvailable(meta !== null)
        // A network failure is not cached, so a short pause then another ask can find the feature a blip had hidden.
        if (meta === null && delays.length > 0) timer = setTimeout(() => ask(delays.slice(1)), delays[0])
      })
    }
    ask(COMMUTE_META_RETRY_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  const costTables = national?.meta.localCosts
  const localView = useMemo(
    () => resolveLocalCosts({ state: formInputs.residenceState ?? selectedState ?? workLocation?.state ?? undefined }, costTables),
    [formInputs.residenceState, selectedState, workLocation, costTables],
  )
  const pinnedEntry = currentZip ? entryByZip.get(currentZip) ?? null : null
  const listedEntries = useMemo(
    () => (pinnedEntry && !visibleEntries.includes(pinnedEntry) ? [pinnedEntry, ...visibleEntries] : visibleEntries),
    [pinnedEntry, visibleEntries],
  )
  const tierFor = useMemo(() => (settledHasIncome ? createTierClassifier(affordability) : null), [settledHasIncome, affordability])
  const listedTiers = useMemo(() => {
    if (!pinnedEntry || scopeTiers.tierByZip.has(pinnedEntry.zip) || !tierFor) return scopeTiers.tierByZip
    return new Map(scopeTiers.tierByZip).set(pinnedEntry.zip, tierFor(pinnedEntry))
  }, [pinnedEntry, scopeTiers, tierFor])
  const scopeCounts = useMemo(() => selectScopeCounts(scopeEntries, scopeTiers, visibleEntries), [scopeEntries, scopeTiers, visibleEntries])

  const compareEntries = useMemo(() => {
    const rows: HousingDataEntry[] = pinnedEntry ? [pinnedEntry] : []
    for (const zip of compareZips) {
      const entry = entryByZip.get(zip)
      if (entry && entry !== pinnedEntry) rows.push(entry)
    }
    return rows
  }, [pinnedEntry, compareZips, entryByZip])
  const compareTiers = useMemo(() => {
    const tiers = new Map<string, AffordabilityTier>()
    for (const entry of compareEntries) tiers.set(entry.zip, tierFor ? tierFor(entry) : 'unknown')
    return tiers
  }, [compareEntries, tierFor])

  const maxPrice = useMemo(() => (hasIncome ? getEffectiveMaxPrice(formInputs, localView) : null), [hasIncome, formInputs, localView])
  const budget = useMemo(() => (hasIncome ? getHousingBudget(formInputs) : null), [hasIncome, formInputs])

  const nextNonce = useCallback(() => ++nonce.current, [])

  useEffect(() => {
    void requestNational()
  }, [])

  useEffect(() => {
    if (scopeStatesKey) void requestStates(scopeStatesKey.split(','))
  }, [scopeStatesKey])

  // A pinned, shared or compared ZIP is shown from its own state's file even when that state is not the one in view.
  useEffect(() => {
    if (!national) return
    const codes = [currentZip, initialShare.zip, ...compareZips].flatMap((zip) => (zip ? [national.router.stateOf(zip)] : []))
    void requestStates(codes.filter((code): code is string => code !== null))
  }, [national, currentZip, initialShare.zip, compareZips])

  const interacted = useFirstInteraction()

  // A link into one state needs that state's file first; the national tier file only feeds the nationwide view, so it
  // waits until the state has drawn, or until the visitor touches the page.
  const startsInArea = initialShare.view === 'state' || initialShare.view === 'zip'
  const [areaDrawn, setAreaDrawn] = useState(false)
  useEffect(() => {
    if (!nationScope && scopeReady) setAreaDrawn(true)
    // A link whose area never opens (an unknown ZIP) must still get the nationwide view.
    const fallback = window.setTimeout(() => setAreaDrawn(true), TIERS_FALLBACK_MS)
    return () => window.clearTimeout(fallback)
  }, [nationScope, scopeReady])
  useEffect(() => {
    if (hasIncome && (!startsInArea || areaDrawn || interacted)) void requestTiers()
  }, [hasIncome, startsInArea, areaDrawn, interacted])
  // A visit that has not touched anything keeps the static map and downloads no map code; a shared view or an entered income needs the real one at once.
  const mapWanted = interacted || hasIncome || initialShare.view !== null || initialShare.workZip !== null

  useEffect(() => {
    if (!mapWanted) return
    let cancelled = false
    void loadStateOutlines().then((outlines) => {
      if (!cancelled) dispatch({ type: 'OUTLINES_LOADED', stateGeoJson: outlines })
    })
    return () => {
      cancelled = true
    }
  }, [mapWanted])

  useEffect(() => trackInputModality(), [])

  const workZipRef = useRef<string | null>(null)

  const applyWorkLocation = useCallback(
    async (location: WorkLocation) => {
      workZipRef.current = location.zip
      dispatch({ type: 'SET_WORK_LOCATION', location })
      const lookup = await lookupCommuteTimes(location.zip)
      if (workZipRef.current === location.zip) {
        dispatch({ type: 'COMMUTE_LOADED', zip: location.zip, lookup, nonce: nextNonce() })
      }
    },
    [nextNonce],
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

  // The commute zone is the result of setting a work ZIP, so the sheet steps aside to show it.
  const handleWorkZipFromUi = useCallback(
    async (zip: string): Promise<string | null> => {
      const error = await handleWorkZipSubmit(zip)
      if (!error && narrow) setSnap('peek')
      return error
    },
    [handleWorkZipSubmit, narrow],
  )

  const handleWorkZipClear = useCallback(() => {
    workZipRef.current = null
    dispatch({ type: 'CLEAR_WORK_LOCATION' })
  }, [])

  const revealArea = useCallback(
    (nextTab?: AreaTab) => {
      if (nextTab) setAreaTab(nextTab)
      if (mode === 'medium') setDrawerOpen(true)
    },
    [mode],
  )

  // Picking a state or ZIP changes the map, so the panel steps aside (phone) instead of hiding the result.
  const handleStateClick = useCallback(
    (stateCode: string) => {
      dispatch({ type: 'SELECT_STATE', stateCode })
      setSnap('peek')
      setAreaTab('summary')
      setSheetTab('areas')
      if (mode === 'medium') setDrawerOpen(true)
    },
    [mode],
  )
  const handleBackToStates = useCallback(() => dispatch({ type: 'BACK_TO_STATES' }), [])

  const openZipUi = useCallback(() => {
    if (mode === 'narrow') {
      setSheetTab('areas')
      setSnap('half')
    } else revealArea()
  }, [mode, revealArea])

  const handleZipMarkerClick = useCallback(
    (zip: string) => {
      dispatch({ type: 'CLICK_ZIP_MARKER', zip })
      openZipUi()
    },
    [openZipUi],
  )

  const handleZipSelect = useCallback(
    (lat: number, lon: number, zip: string) => {
      dispatch({ type: 'SELECT_ZIP', lat, lon, zip, nonce: nextNonce() })
      openZipUi()
    },
    [nextNonce, openZipUi],
  )

  // Esc closes the open drawer wherever focus is, unless something smaller (a tip, the legend, the search list or a dialog) owns that Esc.
  useEffect(() => {
    if (!drawerOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (escapeOwnedElsewhere()) return
      const focusWasInside = document.getElementById('area-drawer')?.contains(document.activeElement)
      setDrawerOpen(false)
      if (focusWasInside) requestAnimationFrame(() => resultsButtonRef.current?.focus())
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const handleCommuteMinutes = useCallback((minutes: number) => dispatch({ type: 'SET_COMMUTE_MINUTES', minutes }), [])
  const handleRushHour = useCallback((value: boolean) => dispatch({ type: 'SET_RUSH_HOUR', value }), [])
  const handleShowUnaffordable = useCallback((value: boolean) => dispatch({ type: 'SET_SHOW_UNAFFORDABLE', value }), [])

  const restoreZip = useCallback((e: HousingDataEntry) => handleZipSelect(e.lat, e.lon, e.zip), [handleZipSelect])
  const [droppedCommuteNotice, setDroppedCommuteNotice] = useState<string | null>(null)
  // Without meta.json the work ZIP field is hidden, so a shared filter would be active with no way to clear it.
  const restoreWorkZip = useCallback(
    async (zip: string) => {
      if (!(await loadCommuteMeta())) {
        setDroppedCommuteNotice(`This link filtered by drive time to ${zip}, but drive-time data is not available right now, so that filter was left off.`)
        return false
      }
      return (await handleWorkZipSubmit(zip)) === null
    },
    [handleWorkZipSubmit],
  )

  const shareRestore = useShareRestore({
    share: initialShare,
    ready: national !== null,
    stateOfZip,
    entryByZip,
    settledStates,
    selectedState,
    onSelectState: handleStateClick,
    onSelectZip: restoreZip,
    onCommuteMinutes: handleCommuteMinutes,
    onRushHour: handleRushHour,
    onWorkZip: restoreWorkZip,
  })

  const neededStatesKey = useMemo(() => {
    if (!reachable) return selectedState ?? ''
    const states = new Set(commuteStates)
    if (workLocation?.state) states.add(workLocation.state)
    return [...states].sort().join(',')
  }, [reachable, commuteStates, workLocation, selectedState])

  useZctaBoundaries(neededStatesKey, dispatch)

  // A picked ZIP is opened once its state's file has brought its coordinates.
  const [pendingPick, setPendingPick] = useState<string | null>(null)
  const handleSearchPick = useCallback(
    (entry: SearchEntry) => {
      const insideArea = commuteActive && reachable?.has(entry.zip)
      // Looking at another state must not quietly change which state's income tax is used.
      if (entry.state && entry.state !== autoState && userInputs.residenceState === null && autoState !== null) changeInputs({ residenceState: autoState })
      if (entry.state && !insideArea && entry.state !== selectedState) dispatch({ type: 'SELECT_STATE', stateCode: entry.state })
      setPendingPick(entry.zip)
    },
    [commuteActive, reachable, selectedState, autoState, userInputs.residenceState, changeInputs],
  )
  useEffect(() => {
    if (!pendingPick) return
    const entry = entryByZip.get(pendingPick)
    if (entry) {
      handleZipSelect(entry.lat, entry.lon, entry.zip)
      setPendingPick(null)
      return
    }
    const code = stateOfZip(pendingPick)
    if (!code || settledStates.has(code)) setPendingPick(null)
    else void requestStates([code])
  }, [pendingPick, entryByZip, stateOfZip, settledStates, handleZipSelect])

  const navSnapshot = useMemo<NavSnapshot>(
    () => ({ state: selection.stateIsWorkFallback ? null : selectedState, zip: selectedZip, areaTab, sheetTab }),
    [selection.stateIsWorkFallback, selectedState, selectedZip, areaTab, sheetTab],
  )
  // The row that opened a card gets focus back once the list has remounted, whichever way the card was closed.
  const returnFocusZip = useRef<string | null>(null)
  const focusClosedCardRow = useCallback(() => {
    const zip = returnFocusZip.current
    returnFocusZip.current = null
    // Focus only moves back for the card's own Back button; the browser's Back leaves it where the visitor had it.
    if (!zip) return
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-zip-row="${zip}"]`)
      const fallback = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ;(row ?? fallback)?.focus()
    })
  }, [])
  const restoreNav = useCallback(
    (snap: NavSnapshot) => {
      setAreaTab(snap.areaTab as AreaTab)
      setSheetTab(snap.sheetTab as SheetTab)
      if (snap.state !== navSnapshot.state) dispatch(snap.state ? { type: 'SELECT_STATE', stateCode: snap.state } : { type: 'BACK_TO_STATES' })
      if (snap.zip) {
        setPendingPick(snap.zip)
        return
      }
      dispatch({ type: 'CLOSE_ZIP_INFO' })
      if (narrow) setSnap('half')
      focusClosedCardRow()
    },
    [navSnapshot.state, narrow, focusClosedCardRow],
  )
  const { closeCardWithBack } = useHistoryNav({ snapshot: navSnapshot, onRestore: restoreNav, isSettling: shareRestore.isSettling })

  const handleCloseZip = useCallback(() => {
    returnFocusZip.current = selectedZip
    if (closeCardWithBack()) return
    dispatch({ type: 'CLOSE_ZIP_INFO' })
    if (narrow) setSnap('half')
    focusClosedCardRow()
  }, [selectedZip, narrow, closeCardWithBack, focusClosedCardRow])

  const toggleCompare = useCallback((zip: string) => {
    setCompareZips((zips) => (zips.includes(zip) ? zips.filter((z) => z !== zip) : [...zips.slice(-(MAX_COMPARED - 1)), zip]))
  }, [])

  const clearCompare = useCallback(() => setCompareZips([]), [])
  const focusCurrentZip = useCallback(() => {
    if (narrow) {
      setSheetTab('you')
      setSnap('full')
    }
    requestAnimationFrame(() => {
      const field = document.getElementById('current-zip')
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'center' })
    })
  }, [narrow])

  const shareState = useMemo((): ShareState => {
    const view = !searched ? null : selectedZip ? 'zip' : selectedState ? 'state' : 'nationwide'
    return {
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
      compare: compareZips,
      workZip: workLocation?.zip ?? null,
      commuteMinutes: work.minutes,
      rushHour: work.rushHour,
      propertyTaxRate: userInputs.propertyTaxRate,
      annualInsurance: userInputs.annualInsurance,
      hoaMonthly: userInputs.hoaMonthly,
      manualMaxPrice: userInputs.manualMaxPrice,
      monthlySpending: userInputs.monthlySpending,
      includeSpending: userInputs.includeSpending,
      view,
      state: view ? selectedState : null,
      zip: view === 'zip' ? selectedZip : null,
    }
  }, [userInputs, searched, selectedState, selectedZip, workLocation, work.minutes, work.rushHour, currentZip, compareZips])

  useEffect(() => {
    saveSessionInputs(safeSessionStorage(), encodeShareState({ ...shareState, compare: [] }))
  }, [shareState])

  const getShare = useCallback(() => {
    return {
      url: buildShareUrl(window.location.origin, window.location.pathname, shareState),
      summary: describeShareContents(shareState),
    }
  }, [shareState])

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
  const fieldRing = useMemo(() => {
    if (!fieldActive) return null
    const bounds = boundsOfPositions(scopeEntries.map((e): [number, number] => [e.lon, e.lat]))
    if (!bounds) return null
    const [[minLon, minLat], [maxLon, maxLat]] = bounds
    const latPad = FIELD_RING_KM / KM_PER_DEGREE
    const lonPad = latPad / Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180)
    return { west: minLon - lonPad, south: minLat - latPad, east: maxLon + lonPad, north: maxLat + latPad }
  }, [fieldActive, scopeEntries])

  // The context dots around an open area come from the neighboring states' files, fetched after the area itself.
  const ringStatesKey = useMemo(() => {
    if (!fieldRing || !national) return ''
    const { west, south, east, north } = fieldRing
    return national.states
      .filter(({ bounds: [w, s, e, n] }) => w <= east && e >= west && s <= north && n >= south)
      .map((s) => s.code)
      .join(',')
  }, [fieldRing, national])
  useEffect(() => {
    if (ringStatesKey) void requestStates(ringStatesKey.split(','))
  }, [ringStatesKey])

  const fieldEntries = useMemo<HousingDataEntry[]>(() => {
    if (!fieldRing) return []
    const { west, south, east, north } = fieldRing
    return loadedEntries.filter((e) => e.lat >= south && e.lat <= north && e.lon >= west && e.lon <= east)
  }, [fieldRing, loadedEntries])
  const fieldTiers = useMemo(
    () => (fieldActive && settledHasIncome ? classifyEntries(fieldEntries, affordability).tierByZip : NO_TIERS.tierByZip),
    [fieldActive, settledHasIncome, fieldEntries, affordability],
  )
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
    // The initial camera is not tuned for the layout, and returning from a state must zoom out again.
    if (nationView && nationVisits > 0) return { key: `nation-${nationVisits}`, bounds: CONTIGUOUS_US_BOUNDS }
    return null
  }, [commuteActive, workLocation, reachable, scopeEntries, settledMinutes, nationView, nationVisits])

  const commuteMessage =
    workLocation && work.commute.status === 'loaded' ? describeCommuteLookup(work.commute.lookup, workLocation.zip) : null

  const context = commuteActive ? 'commute' : selectedState ? 'state' : searched ? 'nationwide' : 'none'
  const sectionTitle = commuteActive
    ? 'Commute zone data'
    : selectedStateName
      ? `${selectedStateName} data`
      : 'National data'
  const scopeText = commuteActive ? `within ${settledMinutes} min of ${workLocation?.zip}` : selectedStateName ? `in ${selectedStateName}` : 'nationwide'

  const showChoropleth = searched && !!stateGeoJson && !selectedState && !commuteActive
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
            hasIncome: settledHasIncome,
            tenure: settledInputs.tenure,
            highlightedZip,
            commuteTimes: commuteActive ? commuteTimes : null,
            rushHour: rushApplied,
            onZipClick: handleZipSelect,
            pinnedZip: pinnedEntry?.zip ?? null,
          },
    [showStateRanking, stateData, settledInputs.tenure, settledHasIncome, handleStateClick, listedEntries, listedTiers, highlightedZip, commuteActive, commuteTimes, rushApplied, handleZipSelect, pinnedEntry, scopeCounts],
  )

  const mapMessage = useMemo(() => {
    if (dataFailed) return 'Housing data could not be loaded. Check your connection and try again.'
    if (!searched) return null
    if (scopePartial) return `${failedScopeStates.map(stateName).join(' and ')} could not be loaded, so these counts leave ${failedScopeStates.length > 1 ? 'them' : 'it'} out.`
    if (!hasIncome) return 'Enter your annual income to see which ZIPs fit your budget.'
    if (commuteActive && scopeEntries.length === 0) return `No ZIPs are within a ${settledMinutes} minute drive. Try a longer drive time.`
    if (counts && counts.withData > 0 && counts.affordable + counts.stretch === 0) {
      return 'No ZIPs fit this budget. Try a higher income or a larger comfortable budget share.'
    }
    return null
  }, [dataFailed, searched, scopePartial, failedScopeStates, hasIncome, commuteActive, scopeEntries.length, settledMinutes, counts])

  const verdict = useMemo(
    () =>
      dataFailed && settledHasIncome
        ? DATA_FAILED_VERDICT
        : describeVerdict({
        hasIncome: settledHasIncome,
        loading: searching,
        tenure: settledInputs.tenure,
        withData: counts?.withData ?? 0,
        affordable: counts?.affordable ?? 0,
        stretch: counts?.stretch ?? 0,
        thinFit: counts?.thinFit ?? 0,
        scope: scopeText,
      }),
    [dataFailed, settledHasIncome, searching, settledInputs.tenure, counts, scopeText],
  )
  const peekLine = settledHasIncome && searched ? `${formatCurrency(settledInputs.annualIncome ?? 0)}: ${verdict.compact}` : verdict.compact

  const boundaryStatus = commuteActive || selectedState ? (zcta.loading ? 'Loading ZIP boundaries...' : zcta.error) : null
  const legendMode = hasIncome ? deriveMapView(showChoropleth, zcta.geoJson, zipMarkers.length).legend : 'hidden'

  // Focus follows a newly opened state so keyboard and screen reader users land on its results.
  const previousState = useRef<string | null>(null)
  useEffect(() => {
    const opened = selectedState !== null && previousState.current !== selectedState
    previousState.current = selectedState
    if (!opened) return
    const active = document.activeElement
    if (active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement) return
    requestAnimationFrame(() => {
      if (narrow) sheetRef.current?.focusHandle()
      else areaHeadingRef.current?.focus({ preventScroll: true })
    })
  }, [selectedState, narrow])

  const selectedInCompare = selectedZip !== null && compareZips.includes(selectedZip)

  // A ZIP highlighted from an earlier visit to the list would scroll the list away from its top when the tab opens, so a tab change forgets it.
  const showTab = useCallback((tab: AreaTab) => {
    setAreaTab(tab)
    dispatch({ type: 'CLEAR_HIGHLIGHT' })
  }, [])

  const areaProps = {
    title: commuteActive ? 'Commute zone' : (selectedStateName ?? 'United States'),
    verdict,
    hasIncome: settledHasIncome,
    loading: searching,
    stats: housingStats,
    counts,
    affordability,
    formInputs,
    budget,
    maxPrice,
    local: localView,
    context,
    stateName: selectedStateName ?? undefined,
    stateCode: selectedState,
    listing,
    showUnaffordableToggle: !!selectedState || commuteActive,
    showUnaffordable,
    onShowUnaffordable: handleShowUnaffordable,
    onExpand: () => {
      if (narrow) {
        setSheetTab('areas')
        setSnap('full')
        requestAnimationFrame(() => document.getElementById('sheet-full-table')?.focus())
      } else setTableOpen(true)
    },
    boundaryStatus,
    compareEntries,
    currentZip,
    tierByZip: compareTiers,
    onCompareRemove: toggleCompare,
    onCompareClear: clearCompare,
    onAddCurrentZip: focusCurrentZip,
    commuteTimes: commuteActive ? commuteTimes : null,
    rushHour: rushApplied,
    onZipClick: handleZipSelect,
    tab: areaTab,
    onTab: showTab,
    headingRef: areaHeadingRef,
  } as const

  const youPanel = (
    <YouPanel
      userInputs={userInputs}
      formInputs={formInputs}
      autoTaxState={taxState && userInputs.residenceState === null ? taxState : null}
      taxNote={taxNote}
      maxPrice={maxPrice}
      local={localView}
      budget={budget}
      onInputsChange={changeInputs}
      workLocation={workLocation}
      onWorkZipSubmit={handleWorkZipFromUi}
      onWorkZipClear={handleWorkZipClear}
      commuteMinutes={driveMinutes}
      maxCommuteMinutes={driveCap}
      onCommuteMinutes={handleCommuteMinutes}
      rushHour={work.rushHour}
      rushHourState={rushState}
      onRushHour={handleRushHour}
      commuteLoading={work.commute.status === 'loading' || rushPending}
      commuteMessage={commuteMessage ?? droppedCommuteNotice}
      reachableCount={reachable && searched ? (settledHasIncome ? scopeCounts.withData : scopeCounts.inArea) : null}
      commuteAvailable={commuteAvailable}
      currentZip={currentZip}
      onCurrentZip={setCurrentZip}
      onStartGuidedSetup={narrow || onboardingDone ? undefined : () => setOnboardingOpen(true)}
    />
  )

  const zipDetail = selectedZipInfo && (
    <ZipDetail
      entry={selectedZipInfo}
      affordability={affordability}
      hasIncome={settledHasIncome}
      backLabel={narrow ? SHEET_TAB_NAME.areas : AREA_TAB_NAME[areaTab]}
      onBack={handleCloseZip}
      onSetWorkZip={(zip) => void handleWorkZipFromUi(zip)}
      isWorkZip={selectedZipInfo.zip === workLocation?.zip}
      drive={commuteActive ? driveEstimates(routeTimes?.[selectedZipInfo.zip], rushState.status === 'ready' ? rushState.estimate : null) : null}
      inCompare={selectedInCompare}
      onToggleCompare={() => toggleCompare(selectedZipInfo.zip)}
      onViewCompare={() => {
        dispatch({ type: 'CLOSE_ZIP_INFO' })
        showAreaTab('compare')
      }}
    />
  )

  const areaContent = zipDetail || <AreaPanel {...areaProps} />

  const steps: StepState[] = [
    { id: 'you', label: 'You' },
    { id: 'area', label: 'Area' },
    { id: 'results', label: 'Results' },
  ]
  // Results is wherever the ZIP list or one ZIP's card is showing; Area is the summary of the place in view.
  const viewStep: StepId = !hasIncome ? 'you' : selectedZip || areaTab !== 'summary' ? 'results' : 'area'
  // Behind the guided setup the stepper follows the dialog: the questions are the You stage, and only the last step shows the Area.
  const currentStep: StepId = onboardingOpen && onboardingStage ? onboardingStage : viewStep

  function onStep(id: StepId) {
    if (id === 'you') {
      setDrawerOpen(false)
      document.getElementById('annual-income')?.focus()
      return
    }
    if (id === 'area' && selectedZip) dispatch({ type: 'CLOSE_ZIP_INFO' })
    if (id === 'area' || !selectedZip) showTab(id === 'area' ? 'summary' : 'zips')
    if (medium) setDrawerOpen(true)
    requestAnimationFrame(() => areaHeadingRef.current?.focus({ preventScroll: true }))
  }

  const phoneLegend = narrow && !docked
  const openDrawer = useCallback(() => {
    setDrawerOpen(true)
    requestAnimationFrame(() => areaHeadingRef.current?.focus({ preventScroll: true }))
  }, [])
  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    requestAnimationFrame(() => resultsButtonRef.current?.focus())
  }, [])

  const stepper = narrow ? null : <Stepper steps={steps} current={currentStep} onStep={onStep} />
  const search = <ZipSearch entries={searchIndex} onActivate={requestSearchIndex} onPick={handleSearchPick} />

  const dockedSheetWidth = Math.min(DOCKED_SHEET_WIDTH_PX, Math.round(window.innerWidth * DOCKED_SHEET_MAX_SHARE))
  // The camera frames what the sheet leaves visible; the full snap frames like half because the map is hidden behind it.
  const inset = useMemo(() => {
    if (!narrow) return { bottom: 0, right: medium && drawerOpen ? DRAWER_WIDTH_PX : 0 }
    if (docked) return snap === 'peek' ? { bottom: PEEK_INSET_PX, right: 0 } : { bottom: 0, right: dockedSheetWidth }
    const mainHeight = mainRef.current?.clientHeight ?? window.innerHeight
    return { bottom: snap === 'peek' ? PEEK_INSET_PX : Math.round(mainHeight / 2), right: 0 }
  }, [narrow, medium, docked, dockedSheetWidth, snap, drawerOpen])

  // The map's own controls sit under a sheet or drawer unless they step aside by the same inset the camera uses.
  const mapInsetStyle = {
    '--map-inset-right': `${inset.right}px`,
    '--map-inset-bottom': narrow && snap === 'peek' ? 'calc(var(--sheet-peek) + env(safe-area-inset-bottom))' : '0px',
  } as React.CSSProperties

  // Focusing a field while the sheet is still sliding up makes the browser scroll the document to it, so the page is told not to
  // and the sheet's own scroller brings the field into view once it has its height.
  const focusIncomeInSheet = useCallback(() => {
    const income = document.getElementById('annual-income')
    if (!income) return
    income.focus({ preventScroll: true })
    const scroller = document.querySelector<HTMLElement>('[data-testid="sheet-scroll"]')
    if (!scroller) return
    const reveal = () => {
      const offset = income.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      scroller.scrollTo({ top: scroller.scrollTop + offset - scroller.clientHeight / 3 })
    }
    reveal()
    window.setTimeout(reveal, SHEET_SETTLE_MS)
  }, [])

  const handleSnap = useCallback(
    (next: Snap) => {
      setSnap(next)
      if (!hasIncome && next !== 'peek') {
        setSheetTab('you')
        requestAnimationFrame(() => focusIncomeInSheet())
      }
    },
    [hasIncome],
  )

  // A soft keyboard leaves a half-height sheet with almost no room, so typing takes the full height.
  const expandForTyping = useCallback(
    (event: React.FocusEvent) => {
      if (snap === 'half' && isTextEntry(event.target) && window.matchMedia('(pointer: coarse)').matches) setSnap('full')
    },
    [snap],
  )

  const mapNode = (
    <div
      role="region"
      aria-label="Interactive map"
      className="relative min-h-0 min-w-0 flex-1"
      style={mapInsetStyle}
    >
      <MapView
        wanted={mapWanted}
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
        rushHour={rushApplied}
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
        inset={inset}
      />
      <MapNotices
        stateName={selectedStateName && !commuteActive ? selectedStateName : null}
        onBackToStates={handleBackToStates}
        message={narrow && !hasIncome ? null : mapMessage}
        onRetry={dataFailed || scopePartial ? retryData : undefined}
        reserveLegend={phoneLegend}
      />
      <div className={phoneLegend ? 'absolute right-3 top-3 z-10' : `absolute left-3 z-10 ${medium || docked ? 'bottom-10' : 'bottom-3'}`}>
        <MapLegend mode={legendMode} affordability={affordability} tenure={affordability.tenure} commuteActive={commuteActive} placement={phoneLegend ? 'below' : 'above'} />
      </div>
      {medium && !drawerOpen && (
        <button
          ref={resultsButtonRef}
          type="button"
          aria-expanded={false}
          aria-controls="area-drawer"
          onClick={openDrawer}
          className="ctl absolute bottom-10 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-gray-500 bg-white px-4 text-sm font-semibold text-gray-900 shadow-md hover:bg-gray-50"
        >
          Results
          {settledHasIncome && searched && <span className="font-normal text-gray-700">{formatNumber(verdict.fit)} fit</span>}
          <svg className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5-5 5 5" /></svg>
        </button>
      )}
      {medium && (
        <div
          role="region"
          aria-label="Area"
          id="area-drawer"
          {...(drawerOpen ? {} : ({ inert: '' } as Record<string, string>))}
          className={`absolute inset-y-0 right-0 z-20 flex w-[var(--column-right)] max-w-full flex-col border-l border-gray-200 bg-white transition-transform duration-300 motion-reduce:transition-none ${drawerOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}`}
        >
          <div className="flex shrink-0 items-center justify-end border-b border-gray-200 px-4 py-1">
            <button type="button" onClick={closeDrawer} className="ctl rounded-lg px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">Close</button>
          </div>
          <div id="area-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="p-4 pb-8">{areaContent}</div>
          </div>
        </div>
      )}
    </div>
  )

  const handleOnboardingStep = useCallback((step: number, stepCount: number) => setOnboardingStage(step === stepCount - 1 ? 'area' : 'you'), [])

  const handleOnboardingWork = useCallback(
    ({ zip, minutes, rushHour }: { zip: string | null; minutes: number; rushHour: boolean }) => {
      handleCommuteMinutes(minutes)
      handleRushHour(rushHour)
      if (zip) void handleWorkZipSubmit(zip)
      else handleWorkZipClear()
    },
    [handleCommuteMinutes, handleRushHour, handleWorkZipSubmit, handleWorkZipClear],
  )

  const showAreaTab = useCallback(
    (tab: AreaTab) => {
      setAreaTab(tab)
      if (narrow) {
        setSheetTab('areas')
        setSnap('half')
      } else revealArea(tab)
    },
    [narrow, revealArea],
  )

  // With no opener to return to (the first visit), focus would fall to the page, so it goes to where the visitor works next.
  const settleFocus = useCallback(() => {
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      if (narrow) sheetRef.current?.focusHandle()
      else document.getElementById('you-title')?.focus({ preventScroll: true })
    })
  }, [narrow])

  // The summary is the answer to the setup, so finishing it shows the summary at its top, whichever tab or ZIP card was open before.
  const landOnSummary = useCallback(() => {
    dispatch({ type: 'CLOSE_ZIP_INFO' })
    showAreaTab('summary')
    requestAnimationFrame(() => {
      const scroller = document.querySelector<HTMLElement>(narrow ? '[data-testid="sheet-scroll"]' : '#area-scroll')
      scroller?.scrollTo({ top: 0 })
      areaHeadingRef.current?.focus({ preventScroll: true })
    })
  }, [narrow, showAreaTab])

  const handleOnboardingFinish = useCallback(
    async (action: OnboardingAction, result: OnboardingResult) => {
      setOnboardingOpen(false)
      if (action === 'map') {
        landOnSummary()
        return
      }
      if (action === 'compare') {
        showAreaTab('compare')
        return
      }
      const [lookup, rush] = await Promise.all([
        result.workZip ? lookupCommuteTimes(result.workZip) : null,
        result.workZip && result.rushHour ? lookupRushHour(result.workZip) : null,
        requestTiers(),
        requestSearch(),
      ])
      const routes = lookup?.status === 'ready' ? lookup.times : null
      const times = routes ? estimatedTimes(routes, rush?.status === 'ready', rush?.status === 'ready' ? rush.estimate.tti : null) : null
      const { tiers: scored, search: names } = housingStore.getSnapshot()
      const top = scored && names ? computeStanding(result.inputs, joinNames(scored, names), {
            commuteTimes: times,
            maxMinutes: result.commuteMinutes,
            workZip: result.workZip,
            local: standingLocalCosts(result.inputs, joinNames(scored, names), result.workZip),
          })?.areas[0] : undefined
      if (top) handleSearchPick({ zip: top.zip, state: top.state, name: top.name })
      else showAreaTab('zips')
    },
    [narrow, handleSearchPick, showAreaTab, landOnSummary],
  )

  const closeOnboarding = useCallback(() => {
    setOnboardingOpen(false)
    settleFocus()
  }, [settleFocus])

  const onboardingEntries = useMemo(() => (onboardingOpen && tiers && searchIndex ? joinNames(tiers, searchIndex) : null), [onboardingOpen, tiers, searchIndex])

  const onboardingNode = onboardingOpen
    ? onboarding({
        inputs: { ...userInputs, residenceLocalTax: homeLocalTax },
        entries: onboardingEntries ?? NO_TIER_ENTRIES,
        entriesLoading: onboardingEntries === null,
        onNeedEntries: requestOnboardingEntries,
        workZip: workLocation?.zip ?? null,
        commuteMinutes: work.minutes,
        rushHour: work.rushHour,
        onApply: changeInputs,
        onWorkChange: handleOnboardingWork,
        onStepChange: handleOnboardingStep,
        onFinish: (action, result) => void handleOnboardingFinish(action, result),
        onSkip: closeOnboarding,
      })
    : null

  const liveRegion = (
    <div role="status" aria-live="polite" className="sr-only" data-testid="live-results">
      {settledHasIncome && searched ? verdict.short : ''}
    </div>
  )

  const fullTable = (
    <ResultsTable listing={listing} full={{ affordability, onPick: () => undefined }} />
  )

  const tableModal = (
    <TableModal
      isOpen={tableOpen}
      onClose={() => setTableOpen(false)}
      title={`${sectionTitle}: full view (${formatNumber(listingCount(listing))} ${listingNoun(listing)})`}
    >
      <ResultsTable listing={listing} full={{ affordability, onPick: () => setTableOpen(false) }} />
    </TableModal>
  )

  if (narrow) {
    const sourceLine = housingStats?.meta ? formatAttribution(housingStats.meta) : null
    return (
      <div className="relative flex h-full flex-col overflow-clip bg-white">
        <header className="flex h-[var(--topbar-height)] shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-3">
          <h1 className="shrink-0 text-lg font-bold leading-none text-gray-900"><a href="/" className="inline-flex min-h-6 items-center rounded pointer-coarse:min-h-11">AffordZip</a></h1>
          <div className="min-w-0 flex-1">{search}</div>
          <ThemeButton />
          <ShareButton getShare={getShare} compact />
        </header>
        <main ref={mainRef} id="main" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col outline-none">
          {mapNode}
          <BottomSheet
            ref={sheetRef}
            snap={snap}
            onSnap={handleSnap}
            peekLine={peekLine}
            action={snap !== 'peek' ? 'Hide results panel' : hasIncome ? 'Show results panel' : 'Opens the income field'}
            label="Results panel"
            docked={docked}
            resetKey={`${selectedZip ?? ''}|${selectedState ?? ''}|${workLocation?.zip ?? ''}|${sheetTab}`}
            stickyHeader={selectedZipInfo ? null : <TabList tabs={SHEET_TABS} selected={sheetTab} onSelect={setSheetTab} label="Panel sections" idPrefix="sheet" />}
          >
            <div onFocusCapture={expandForTyping}>
              {selectedZipInfo ? (
                <div className="p-4">{zipDetail}</div>
              ) : (
                <>
                  <TabPanel idPrefix="sheet" id="you" active={sheetTab === 'you'} className="space-y-4 p-4">
                    {youPanel}
                    <TakeHomeCard budget={budget} />
                  </TabPanel>
                  <TabPanel idPrefix="sheet" id="areas" active={sheetTab === 'areas'} className="p-4">
                    {snap === 'full' ? (
                      <div id="sheet-full-table" tabIndex={-1} aria-label="Full table" role="region" className="h-[calc(100dvh-14rem)] min-h-64 outline-none">{fullTable}</div>
                    ) : (
                      <AreaPanel {...areaProps} stacked />
                    )}
                  </TabPanel>
                  <TabPanel idPrefix="sheet" id="options" active={sheetTab === 'options'} className="space-y-4 p-4">
                    {!onboardingDone && <GuidedSetupButton onClick={() => setOnboardingOpen(true)} />}
                    <CopyLinkButton getShare={getShare} />
                    <nav aria-label="About" className="rounded-xl border border-gray-200">
                      <h2 className="px-3 pt-3 text-sm font-semibold text-gray-900">About</h2>
                      <ul className="divide-y divide-gray-100">
                        {FOOTER_LINKS.map((link) => (
                          <li key={link.href}>
                            <a href={link.href} className="ctl flex items-center px-3 text-sm text-gray-900 hover:bg-gray-50">{link.label}</a>
                          </li>
                        ))}
                      </ul>
                    </nav>
                    <p className="text-xs text-gray-700">{SITE.disclaimer}</p>
                    {sourceLine && <p className="text-xs text-gray-700">{sourceLine}</p>}
                    {onboardingDone && <RedoGuidedSetupLink onClick={() => setOnboardingOpen(true)} className="-mx-1 px-1" />}
                  </TabPanel>
                </>
              )}
            </div>
          </BottomSheet>
        </main>
        {liveRegion}
        {tableModal}
        {onboardingNode}
      </div>
    )
  }

  return (
    <div className="relative flex h-full flex-col overflow-clip bg-white">
      <TopBar
        steps={stepper}
        search={search}
        share={<ShareButton getShare={getShare} />}
      />
      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 outline-none">
        <section aria-labelledby="you-title" className="flex w-[var(--column-left)] shrink-0 flex-col border-r border-gray-200 bg-white">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="you-title" tabIndex={-1} className="text-base font-bold text-gray-900 outline-none">You</h2>
              {onboardingDone && <RedoGuidedSetupLink onClick={() => setOnboardingOpen(true)} />}
            </div>
            {youPanel}
          </div>
          <div className="shrink-0 border-t border-gray-200 bg-white p-3">
            <TakeHomeCard budget={budget} />
          </div>
        </section>
        {mapNode}
        {mode === 'wide' && (
          <section aria-label="Area" className="flex w-[var(--column-right)] shrink-0 flex-col border-l border-gray-200 bg-white">
            <div id="area-scroll" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="p-4 pb-8">{areaContent}</div>
            </div>
          </section>
        )}
      </main>
      {liveRegion}
      {tableModal}
      {onboardingNode}
    </div>
  )
}
