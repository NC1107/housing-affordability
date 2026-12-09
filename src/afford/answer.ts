import type { AffordabilityInputs, TierEntry } from '../types'
import { describeVintages } from '../data/attribution'
import { SITE } from '../data/site'
import manifest from '../data/dataManifest.json'
import {
  HOUSING_NATIONAL_KEY,
  HOUSING_TIERS_KEY,
  housingShardKey,
  isThinFor,
  resolveDataFile,
  type DataMeta,
  type HousingRecord,
  type QualityKind,
} from '../shared/dataContract'
import { decodeNationalFile, decodeStateFile, decodeTierFile } from '../shared/housingFile'
import { getHousingBudget } from '../services/budget'
import { DEFAULT_AFFORDABILITY } from '../services/defaults'
import { resolveLocalCosts, withLocalCosts, type LocalCosts } from '../services/localCosts'
import { calculateFullMonthlyPayment, getPriceLimits } from '../services/mortgage'
import { STATE_CODES, type StateCode } from '../services/tax'
import { classifyEntries } from '../services/tiers'
import { applyShareState, buildShareUrl, type ShareState } from '../utils/urlState'
import { STATE_NAMES } from '../utils/stateNames'
import { AFFORD_PATH, canonicalQuery, type AffordParams } from './params'

export const CHEAPEST_COUNT = 10
export const METRO_ZIPS_PATH = '/metro-zips.json'

/** Reads a file the site already serves, such as `/data/housing/MD.<hash>.json`. */
export type AssetFetch = (path: string) => Promise<Response>

export class AffordInputError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '))
  }
}

export class AffordDataError extends Error {}

export interface MetroZipFile {
  metros: Record<string, { label: string; title: string; states: string[]; zips: string[] }>
}

export interface CheapestZip {
  zip: string
  name: string | null
  state: string | null
  medianHomeValue: number | null
  medianRent: number | null
  /** Principal, interest, tax, insurance, PMI and HOA at the median value; buying only. */
  estimatedMonthlyCost: number | null
}

export interface AffordAnswer {
  inputs: AffordParams
  notes: string[]
  assumptions: {
    summary: string
    loanTermYears: number
    downPaymentPct: number | null
    closingCostPct: number
    interestRatePct: number
    comfortablePctOfTakeHome: number
    maxDebtToIncomePct: number
    propertyTaxRatePct: number
    annualInsurance: number
    incomeTaxState: string | null
    localIncomeTax: string | null
  }
  takeHome: {
    annual: number
    monthly: number
    grossMonthly: number
    federalTax: number
    stateTax: number
    payrollTax: number
    localTax: number
    effectiveTaxRatePct: number
  }
  budget: {
    comfortableMonthly: number
    lenderMaxMonthly: number
    comfortablePrice: number | null
    lenderMaxPrice: number | null
    /** True when the cash entered, not income, holds the lender price down. */
    cashLimited: boolean | null
    currentRentPctOfTakeHome: number | null
  }
  scope: { kind: 'nationwide' | 'state' | 'metro'; code: string | null; label: string; zipsWithData: number }
  counts: { affordable: number; stretch: number; overBudget: number; thinData: number; thinDataWithinBudget: number }
  cheapestAffordable: CheapestZip[]
  data: { acsVintage: number | null; hpiYear: number | null; vintages: string | null }
  links: { page: string; json: string; map: string; methodology: string; guide: string; sources: string; metro: string | null }
}

const STATES = new Set<string>(STATE_CODES)

/** Prices come from medians and a model, so they are given to the nearest thousand like the guide does. */
const roundPrice = (value: number) => Math.round(value / 1000) * 1000

const absolute = (path: string) => `${SITE.url}${path}`

function dataPath(key: string): string {
  return `/data/${resolveDataFile(manifest, key)}`
}

async function readJson(fetchAsset: AssetFetch, path: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetchAsset(path)
  } catch {
    throw new AffordDataError(`${path} could not be read`)
  }
  if (!response.ok) throw new AffordDataError(`${path} responded ${response.status}`)
  try {
    return await response.json()
  } catch {
    throw new AffordDataError(`${path} is not valid JSON`)
  }
}

export async function readMetroZips(fetchAsset: AssetFetch): Promise<MetroZipFile> {
  return (await readJson(fetchAsset, METRO_ZIPS_PATH)) as MetroZipFile
}

function describeAssumptions(inputs: AffordabilityInputs, local: LocalCosts, taxState: string | null, tenure: 'buy' | 'rent'): string {
  const tax = taxState ? `${taxState} income tax` : 'no state income tax'
  const filing = { single: 'single filer', married_joint: 'married filing jointly', head_of_household: 'head of household' }[inputs.filingStatus]
  const base = `${filing}, federal and payroll tax plus ${tax}; comfortable budget ${inputs.comfortPct}% of take-home pay; lender limit ${inputs.backDtiPct}% of gross income minus debts`
  if (tenure === 'rent') return `Assumes ${base}. Rent tiers use median gross rent.`
  const down = inputs.cashForDownPayment === null ? `${inputs.assumedDownPct}% down` : 'your cash as down payment after closing costs'
  return `Assumes ${base}; ${inputs.loanTermYears}-year fixed loan at ${inputs.interestRate}%, ${down}, ${inputs.closingCostPct}% closing costs, property tax ${local.propertyTaxRate.toFixed(2)}% and insurance $${Math.round(local.annualInsurance).toLocaleString('en-US')} a year at the local average. Prices are rounded to the nearest $1,000.`
}

async function loadShard(fetchAsset: AssetFetch, cache: Map<string, Promise<HousingRecord[]>>, code: string): Promise<HousingRecord[]> {
  let shard = cache.get(code)
  if (!shard) {
    shard = readJson(fetchAsset, dataPath(housingShardKey(code))).then(decodeStateFile)
    cache.set(code, shard)
  }
  return shard
}

const hasValue = (record: Pick<HousingRecord, 'medianHomeValue' | 'medianRent'>) => record.medianHomeValue !== null || record.medianRent !== null

/** Everything the answer needs from the shipped data, computed with the same services the map uses. */
export async function computeAffordAnswer(
  parsed: { params: AffordParams; share: ShareState; notes: string[] },
  fetchAsset: AssetFetch,
): Promise<AffordAnswer> {
  const { params, share } = parsed
  const tenure = params.mode
  const kind: QualityKind = tenure === 'rent' ? 'rent' : 'value'
  const shards = new Map<string, Promise<HousingRecord[]>>()

  const { file: national, router } = decodeNationalFile(await readJson(fetchAsset, dataPath(HOUSING_NATIONAL_KEY)))
  const meta: DataMeta = national.meta
  const tables = meta.localCosts

  const metroFile = params.metro ? await readMetroZips(fetchAsset) : null
  const metro = params.metro && metroFile ? metroFile.metros[params.metro] ?? null : null
  if (params.metro && !metro) throw new AffordInputError(['metro must be the slug of a metro guide listed at /metro, for example denver-co.'])

  let homeRecord: HousingRecord | null = null
  if (params.zip) {
    const code = router.stateOf(params.zip)
    homeRecord = code && code !== 'other' ? (await loadShard(fetchAsset, shards, code)).find((record) => record.zip === params.zip) ?? null : null
    if (!homeRecord) throw new AffordInputError([`zip ${params.zip} is not in the housing data. Use a five-digit ZIP code of a US place, or leave zip out.`])
  }

  const stateOrNull = (code: string | undefined | null): StateCode | null => (code && STATES.has(code) ? (code as StateCode) : null)
  const metroState = stateOrNull(metro?.states[0])
  const taxState = stateOrNull(params.state) ?? stateOrNull(homeRecord?.state) ?? metroState
  const inputs: AffordabilityInputs = {
    ...applyShareState(DEFAULT_AFFORDABILITY, share),
    residenceState: taxState,
    residenceLocalTax: homeRecord?.localTax ?? null,
  }

  const budget = getHousingBudget(inputs)
  if (!budget) throw new AffordInputError(['income must be more than 0.'])

  const costState = metroState ?? stateOrNull(params.state) ?? stateOrNull(homeRecord?.state) ?? undefined
  const local = resolveLocalCosts({ state: costState }, tables)
  const limits = tenure === 'buy' ? getPriceLimits(inputs, local) : null

  let scope: Omit<AffordAnswer['scope'], 'zipsWithData'>
  let entries: Array<TierEntry & LocalCosts>
  if (metro && params.metro) {
    const wanted = new Set(metro.zips)
    const records = (await Promise.all(metro.states.filter((code) => national.states.some((s) => s.code === code)).map((code) => loadShard(fetchAsset, shards, code)))).flat()
    entries = withLocalCosts(records.filter((record) => wanted.has(record.zip) && hasValue(record)), tables)
    scope = { kind: 'metro', code: params.metro, label: metro.label }
  } else if (params.state) {
    entries = withLocalCosts((await loadShard(fetchAsset, shards, params.state)).filter(hasValue), tables)
    scope = { kind: 'state', code: params.state, label: STATE_NAMES[params.state] ?? params.state }
  } else {
    entries = withLocalCosts(decodeTierFile(await readJson(fetchAsset, dataPath(HOUSING_TIERS_KEY))), tables)
    scope = { kind: 'nationwide', code: null, label: 'the United States' }
  }

  const { tierByZip, counts } = classifyEntries(entries, inputs)
  const figure = (entry: TierEntry) => (tenure === 'rent' ? entry.medianRent : entry.medianHomeValue)
  const picked = entries
    .filter((entry) => tierByZip.get(entry.zip) === 'affordable' && !isThinFor(entry.quality, kind) && figure(entry) !== null)
    .sort((a, b) => figure(a)! - figure(b)! || a.zip.localeCompare(b.zip))
    .slice(0, CHEAPEST_COUNT)

  const needsNames = picked.filter((entry) => entry.name === undefined && entry.state)
  const named = new Map<string, string>()
  for (const code of new Set(needsNames.map((entry) => entry.state!))) {
    for (const record of await loadShard(fetchAsset, shards, code)) if (record.name) named.set(record.zip, record.name)
  }

  const cheapestAffordable = picked.map((entry): CheapestZip => ({
    zip: entry.zip,
    name: entry.name ?? named.get(entry.zip) ?? null,
    state: entry.state ?? null,
    medianHomeValue: entry.medianHomeValue,
    medianRent: entry.medianRent,
    estimatedMonthlyCost: tenure === 'buy' && entry.medianHomeValue !== null ? Math.round(calculateFullMonthlyPayment(entry.medianHomeValue, inputs, entry).total) : null,
  }))

  const mapState: ShareState = {
    ...share,
    filingState: taxState,
    view: scope.kind === 'nationwide' ? null : 'state',
    state: scope.kind === 'metro' ? metroState : scope.kind === 'state' ? params.state : null,
  }
  const query = canonicalQuery(params)
  const takeHome = budget.takeHome

  return {
    inputs: params,
    notes: parsed.notes,
    assumptions: {
      summary: describeAssumptions(inputs, local, taxState, tenure),
      loanTermYears: inputs.loanTermYears,
      downPaymentPct: inputs.cashForDownPayment === null ? inputs.assumedDownPct : null,
      closingCostPct: inputs.closingCostPct,
      interestRatePct: inputs.interestRate,
      comfortablePctOfTakeHome: inputs.comfortPct,
      maxDebtToIncomePct: inputs.backDtiPct,
      propertyTaxRatePct: Math.round(local.propertyTaxRate * 100) / 100,
      annualInsurance: Math.round(local.annualInsurance),
      incomeTaxState: taxState,
      localIncomeTax: budget.localTaxNote?.replace('Add My current ZIP', 'Add the zip parameter') ?? null,
    },
    takeHome: {
      annual: Math.round(takeHome.takeHomeAnnual),
      monthly: Math.round(takeHome.takeHomeMonthly),
      grossMonthly: Math.round(budget.grossMonthly),
      federalTax: Math.round(takeHome.federal),
      stateTax: Math.round(takeHome.state),
      payrollTax: Math.round(takeHome.socialSecurity + takeHome.medicare + takeHome.additionalMedicare + takeHome.statePayroll),
      localTax: Math.round(takeHome.local),
      effectiveTaxRatePct: Math.round(takeHome.effectiveRate * 1000) / 10,
    },
    budget: {
      comfortableMonthly: Math.round(budget.comfortableMonthly),
      lenderMaxMonthly: Math.round(budget.lenderMaxMonthly),
      comfortablePrice: limits ? roundPrice(limits.comfortable) : null,
      lenderMaxPrice: limits ? roundPrice(limits.lender) : null,
      cashLimited: limits ? limits.cashLimited : null,
      currentRentPctOfTakeHome: params.rent !== null && takeHome.takeHomeMonthly > 0 ? Math.round((params.rent / takeHome.takeHomeMonthly) * 100) : null,
    },
    scope: { ...scope, zipsWithData: counts.withData },
    counts: {
      affordable: counts.affordable,
      stretch: counts.stretch,
      overBudget: counts.unaffordable,
      thinData: counts.thin,
      thinDataWithinBudget: counts.thinFit,
    },
    cheapestAffordable,
    data: { acsVintage: meta.acsVintage, hpiYear: meta.hpiYear, vintages: describeVintages(meta) },
    links: {
      page: absolute(`${AFFORD_PATH}?${query}`),
      json: absolute(`${AFFORD_PATH}.json?${query}`),
      map: buildShareUrl(SITE.url, '/', mapState),
      methodology: absolute('/methodology'),
      guide: absolute('/guide'),
      sources: absolute('/sources'),
      metro: params.metro ? absolute(`/metro/${params.metro}`) : null,
    },
  }
}
