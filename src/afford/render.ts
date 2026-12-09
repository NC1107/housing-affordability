import { SITE } from '../data/site'
import { formatCurrency, formatNumber } from '../utils/format'
import { STATE_NAMES } from '../utils/stateNames'
import type { AffordAnswer } from './answer'
import { AFFORD_PARAMS, AFFORD_PATH, canonicalQuery } from './params'
import { EXAMPLE_QUERIES, isExampleQuery } from './examples'

export interface RenderedPage {
  title: string
  description: string
  canonical: string
  robots: string
  mainHtml: string
}

const FILING_LABEL = { single: 'Single', married: 'Married filing jointly', hoh: 'Head of household' } as const

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

const money = (value: number) => formatCurrency(value)
const perMonth = (value: number) => `${formatCurrency(value)} a month`
const relative = (url: string) => (url.startsWith(SITE.url) ? url.slice(SITE.url.length) || '/' : url)

function areaPhrase(answer: AffordAnswer): string {
  return answer.scope.kind === 'nationwide' ? 'in the United States' : answer.scope.kind === 'metro' ? `in the ${answer.scope.label}` : `in ${answer.scope.label}`
}

const HOUSEHOLD = { single: 'single filer', married: 'married couple filing jointly', hoh: 'head-of-household filer' } as const

/** The sentences an assistant can quote whole: who, what they take home, what they can spend and how many ZIP codes fit. */
export function headline(answer: AffordAnswer): string {
  const { inputs, takeHome, budget, counts, scope } = answer
  const buying = inputs.mode === 'buy'
  const who = `A ${HOUSEHOLD[inputs.filing]} earning ${money(inputs.income)} a year who wants to ${buying ? 'buy' : 'rent'} ${areaPhrase(answer)} takes home about ${perMonth(takeHome.monthly)}.`
  const spend = buying
    ? `A comfortable home price is about ${money(budget.comfortablePrice ?? 0)} and a lender would allow up to about ${money(budget.lenderMaxPrice ?? 0)}.`
    : `A comfortable rent is about ${perMonth(budget.comfortableMonthly)} and a lender-style limit is about ${perMonth(budget.lenderMaxMonthly)}.`
  const tiers = `Of ${formatNumber(scope.zipsWithData)} ZIP codes with a median ${buying ? 'home value' : 'rent'}, ${formatNumber(counts.affordable)} are Affordable, ${formatNumber(counts.stretch)} are Stretch, ${formatNumber(counts.overBudget)} are Over budget and ${formatNumber(counts.thinData)} have thin data.`
  return `${who} ${spend} ${tiers}`
}

function describeInputs(answer: AffordAnswer): Array<[string, string]> {
  const { inputs } = answer
  const rows: Array<[string, string]> = [
    ['Gross annual income', money(inputs.income)],
    ['Filing status', FILING_LABEL[inputs.filing]],
    ['Looking to', inputs.mode === 'buy' ? 'Buy a home' : 'Rent'],
    ['State of residence', inputs.state ? `${STATE_NAMES[inputs.state] ?? inputs.state} (${inputs.state})` : 'Not given: federal and payroll tax only'],
  ]
  if (inputs.mode === 'buy') rows.push(['Cash for down payment and closing costs', inputs.cash === null ? 'Not given: 20% down assumed' : money(inputs.cash)])
  rows.push(['Interest rate', `${inputs.rate}%`], ['Monthly debts', money(inputs.debts)])
  if (inputs.rent !== null) rows.push(['Current rent', `${perMonth(inputs.rent)}${answer.budget.currentRentPctOfTakeHome === null ? '' : `, ${answer.budget.currentRentPctOfTakeHome}% of take-home pay`}`])
  if (inputs.zip) rows.push(['Current ZIP', inputs.zip])
  if (inputs.metro) rows.push(['Metro', answer.scope.label])
  rows.push(['ZIP codes counted', answer.scope.kind === 'nationwide' ? 'All of the United States' : answer.scope.label])
  return rows
}

function definitionList(rows: ReadonlyArray<readonly [string, string]>): string {
  return `<dl class="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,22rem)_1fr]">${rows
    .map(([term, value]) => `<dt class="text-gray-600">${escapeHtml(term)}</dt><dd class="font-medium text-gray-900 sm:!mt-0">${escapeHtml(value)}</dd>`)
    .join('')}</dl>`
}

const TABLE = 'w-full border-collapse text-sm tabular-nums'
const HEAD_CELL = 'border-b border-gray-200 px-3 py-2 text-right'
const BODY_ROW = 'border-b border-gray-100'

function cheapestTable(answer: AffordAnswer): string {
  const renting = answer.inputs.mode === 'rent'
  if (answer.cheapestAffordable.length === 0) {
    return `<p>No ZIP code with reliable data fits the comfortable budget ${areaPhrase(answer)}. Raise the income, or look at the Stretch ZIP codes on the map.</p>`
  }
  const head = `<th scope="col" class="border-b border-gray-200 py-2 pr-3 text-left">ZIP and place</th><th scope="col" class="${HEAD_CELL}">${renting ? 'Median rent' : 'Median home value'}</th><th scope="col" class="${HEAD_CELL}">${renting ? 'Median home value' : 'Median rent'}</th>${renting ? '' : `<th scope="col" class="${HEAD_CELL}">Estimated monthly cost</th>`}`
  const rows = answer.cheapestAffordable.map((zip) => {
    const place = zip.name ? `${zip.zip} ${zip.name}` : zip.zip
    const value = zip.medianHomeValue === null ? 'No data' : money(zip.medianHomeValue)
    const rent = zip.medianRent === null ? 'No data' : `${money(zip.medianRent)}/mo`
    const first = renting ? rent : value
    const second = renting ? value : rent
    const cost = renting ? '' : `<td class="whitespace-nowrap px-3 py-2 text-right">${zip.estimatedMonthlyCost === null ? 'No data' : `${money(zip.estimatedMonthlyCost)}/mo`}</td>`
    return `<tr class="${BODY_ROW}"><th scope="row" class="py-2 pr-3 text-left font-medium text-gray-900">${escapeHtml(place)}</th><td class="whitespace-nowrap px-3 py-2 text-right">${escapeHtml(first)}</td><td class="whitespace-nowrap px-3 py-2 text-right">${escapeHtml(second)}</td>${cost}</tr>`
  })
  return `<div class="scroll-cue -mx-4 mt-3 overflow-x-auto px-4" tabindex="0" role="region" aria-label="Cheapest affordable ZIP codes"><table class="${TABLE} min-w-[28rem]" data-testid="afford-cheapest"><caption class="sr-only">The ${answer.cheapestAffordable.length} lowest-priced ZIP codes within the comfortable budget</caption><thead class="text-left text-gray-600"><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
}

function tierTable(answer: AffordAnswer): string {
  const { counts, scope } = answer
  const rows: Array<[string, string, number]> = [
    ['Affordable', 'Fits the comfortable budget', counts.affordable],
    ['Stretch', 'Above comfortable, within the lender maximum', counts.stretch],
    ['Over budget', 'Above the lender maximum', counts.overBudget],
    ['Thin data', `Low-confidence, top-coded or age-restricted figure; ${formatNumber(counts.thinDataWithinBudget)} of these would otherwise fit`, counts.thinData],
  ]
  const body = rows.map(([tier, meaning, count]) => `<tr class="${BODY_ROW}"><th scope="row" class="py-2 pr-3 text-left font-medium text-gray-900">${tier}<span class="block text-sm font-normal text-gray-600">${escapeHtml(meaning)}</span></th><td class="px-3 py-2 text-right align-top">${formatNumber(count)}</td></tr>`).join('')
  return `<table class="${TABLE}" data-testid="afford-tiers"><caption class="sr-only">ZIP codes by tier ${escapeHtml(areaPhrase(answer))}, out of ${formatNumber(scope.zipsWithData)}</caption><thead class="text-left text-gray-600"><tr><th scope="col" class="border-b border-gray-200 py-2 pr-3">Tier</th><th scope="col" class="${HEAD_CELL} whitespace-nowrap">ZIP codes</th></tr></thead><tbody>${body}</tbody></table>`
}

export function renderAnswer(answer: AffordAnswer): RenderedPage {
  const { inputs, takeHome, budget, links, assumptions } = answer
  const query = canonicalQuery(inputs)
  const buying = inputs.mode === 'buy'
  const budgetRows: Array<[string, string]> = [
    ['Comfortable monthly housing budget', perMonth(budget.comfortableMonthly)],
    ['Lender maximum monthly housing cost', perMonth(budget.lenderMaxMonthly)],
  ]
  if (buying) {
    budgetRows.push(['Comfortable home price', money(budget.comfortablePrice ?? 0)], ['Lender maximum home price', `${money(budget.lenderMaxPrice ?? 0)}${budget.cashLimited ? ' (limited by your cash)' : ''}`])
  }
  const takeHomeRows: Array<[string, string]> = [
    ['Take-home pay', `${perMonth(takeHome.monthly)} (${money(takeHome.annual)} a year)`],
    ['Gross income', perMonth(takeHome.grossMonthly)],
    ['Federal income tax', `${money(takeHome.federalTax)} a year`],
    ['State income tax', `${money(takeHome.stateTax)} a year`],
    ['Social Security, Medicare and state payroll tax', `${money(takeHome.payrollTax)} a year`],
    ...(takeHome.localTax > 0 ? [['Local income tax', `${money(takeHome.localTax)} a year`] as [string, string]] : []),
    ['Share of income paid in tax', `${takeHome.effectiveTaxRatePct}%`],
  ]

  const metroLink = links.metro ? `<li><a href="${escapeHtml(relative(links.metro))}">Metro guide for ${escapeHtml(answer.scope.label)}</a>: every ZIP code in the metro at four incomes.</li>` : ''
  const mainHtml = `
<div data-testid="afford-page">
  <h1>What can ${money(inputs.income)} a year afford?</h1>
  <p class="lede" data-testid="afford-headline">${escapeHtml(headline(answer))}</p>
  ${answer.notes.length ? `<ul data-testid="afford-notes">${answer.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>` : ''}

  <h2>Your inputs</h2>
  ${definitionList(describeInputs(answer))}

  <h2>Assumptions</h2>
  <p data-testid="afford-assumptions">${escapeHtml(assumptions.summary)}</p>
  ${assumptions.localIncomeTax ? `<p>${escapeHtml(assumptions.localIncomeTax)}</p>` : ''}

  <h2>Take-home pay</h2>
  ${definitionList(takeHomeRows)}

  <h2>${buying ? 'How much home' : 'How much rent'} the budget allows</h2>
  ${definitionList(budgetRows)}
  <p>The comfortable budget is ${assumptions.comfortablePctOfTakeHome}% of take-home pay, covering ${buying ? 'principal, interest, property tax, insurance and mortgage insurance' : 'rent'}.
  The lender maximum counts gross income and monthly debts against a ${assumptions.maxDebtToIncomePct}% debt-to-income limit.</p>

  <h2>ZIP codes by tier ${escapeHtml(areaPhrase(answer))}</h2>
  ${tierTable(answer)}

  <h2>Cheapest reliable ZIP codes within the comfortable budget</h2>
  <p>The ${answer.cheapestAffordable.length || ''} lowest ${buying ? 'median home values' : 'median rents'} among Affordable ZIP codes, leaving out thin-data ZIP codes.</p>
  ${cheapestTable(answer)}

  <h2>Open this on the map</h2>
  <p><a href="${escapeHtml(relative(links.map))}" data-testid="afford-map-link">Open this on the map</a> to see every ZIP code colored by tier with these same inputs, and to change them.</p>

  <h2>Learn more</h2>
  <ul>
    <li><a href="/methodology">Methodology</a>: how take-home pay, tiers and data quality flags work.</li>
    <li><a href="/guide">Guide</a>: the budget, tiers and what moves affordability, with worked figures.</li>
    <li><a href="/sources">Sources</a>: ${escapeHtml(answer.data.vintages ?? 'Census ACS and FHFA house price index')}.</li>
    ${metroLink}
    <li><a href="${escapeHtml(relative(links.json))}">This answer as JSON</a>.</li>
  </ul>
  <p class="text-sm text-gray-600">${escapeHtml(SITE.disclaimer)} Figures are medians for whole ZIP codes and do not describe any single listing.</p>
</div>`

  const headlineNumbers = buying
    ? `take-home ${perMonth(takeHome.monthly)}, comfortable price ${money(budget.comfortablePrice ?? 0)}, lender maximum ${money(budget.lenderMaxPrice ?? 0)}`
    : `take-home ${perMonth(takeHome.monthly)}, comfortable rent ${perMonth(budget.comfortableMonthly)}, lender maximum ${perMonth(budget.lenderMaxMonthly)}`
  const where = answer.scope.kind === 'nationwide' ? '' : ` in ${answer.scope.label}`
  const description = `${FILING_LABEL[inputs.filing]}, ${money(inputs.income)} income${where}: ${headlineNumbers}. ${formatNumber(answer.counts.affordable)} ZIP codes Affordable, ${formatNumber(answer.counts.stretch)} Stretch, ${formatNumber(answer.counts.overBudget)} Over budget.`

  return {
    title: `${buying ? 'Home price' : 'Rent'} you can afford on ${money(inputs.income)}${where}`,
    description,
    canonical: `${SITE.url}${AFFORD_PATH}?${query}`,
    robots: isExampleQuery(query) ? 'index, follow' : 'noindex, follow',
    mainHtml,
  }
}

export function renderInputError(errors: readonly string[]): RenderedPage {
  const rows = AFFORD_PARAMS.map((spec) => `<tr class="${BODY_ROW}"><th scope="row" class="py-2 pr-3 text-left align-top font-medium text-gray-900"><code>${spec.name}</code>${spec.required ? ' (required)' : ''}</th><td class="px-3 py-2 align-top">${escapeHtml(spec.summary)}. ${escapeHtml(spec.limits)}.</td></tr>`).join('')
  const example = EXAMPLE_QUERIES[0]
  const mainHtml = `
<div data-testid="afford-error">
  <h1>These inputs cannot be used</h1>
  <p class="lede">Fix the following and request the page again.</p>
  <ul>${errors.map((error) => `<li>${escapeHtml(error)}</li>`).join('')}</ul>
  <h2>Valid parameters</h2>
  <p>Put them in the query string. Unknown parameters are ignored.</p>
  <table class="${TABLE}"><caption class="sr-only">Accepted query parameters</caption><thead class="text-left text-gray-600"><tr><th scope="col" class="border-b border-gray-200 py-2 pr-3">Parameter</th><th scope="col" class="border-b border-gray-200 px-3 py-2">Meaning and limits</th></tr></thead><tbody>${rows}</tbody></table>
  <h2>Example</h2>
  <p><a href="${AFFORD_PATH}?${escapeHtml(example)}">${SITE.url}${AFFORD_PATH}?${escapeHtml(example)}</a></p>
  <p>Add <code>.json</code> after <code>${AFFORD_PATH}</code> for the same answer as JSON. The full description is in <a href="/llms.txt">/llms.txt</a>.</p>
</div>`
  return {
    title: 'AffordZip answer pages: valid parameters',
    description: 'The query parameters the AffordZip /afford page accepts: income, state, filing, mode, cash, rate, debts, rent, zip and metro.',
    canonical: `${SITE.url}${AFFORD_PATH}`,
    robots: 'noindex, follow',
    mainHtml,
  }
}

const FALLBACK_STYLE = `body{margin:0;font:16px/1.7 system-ui,sans-serif;color:#1f2937;background:#fff}main{max-width:48rem;margin:0 auto;padding:1.5rem 1rem}h1{font-size:1.875rem;line-height:1.2}a{color:#1d4ed8}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e5e7eb;padding:.4rem .5rem;text-align:left}code{background:#f3f4f6;padding:0 .3rem}@media (prefers-color-scheme:dark){body{background:#0e1420;color:#d9e0ea}a{color:#7db1fb}th,td{border-color:#263044}code{background:#1a2234}}`

const SHELL_TITLE = 'AFFORD_SHELL_TITLE'
const SHELL_DESCRIPTION = 'AFFORD_SHELL_DESCRIPTION'
const SHELL_URL = `${SITE.url}/afford-shell`
const SHELL_ROBOTS = 'AFFORD_SHELL_ROBOTS'
const SHELL_MAIN = 'AFFORD_SHELL_MAIN'
export const SHELL_PATH = '/afford-shell'
export const SHELL_MARKERS = { title: SHELL_TITLE, description: SHELL_DESCRIPTION, robots: SHELL_ROBOTS, main: SHELL_MAIN } as const

/**
 * Puts the page inside the site's own built layout (header, footer, stylesheet, theme script), which a static
 * template page carries with placeholders. A site without the template still gets a complete, plain document.
 */
export function assemblePage(page: RenderedPage, shell: string | null): string {
  const title = escapeHtml(page.title)
  const description = escapeHtml(page.description)
  const canonical = escapeHtml(page.canonical)
  if (shell?.includes(SHELL_MAIN)) {
    return shell
      .replaceAll(SHELL_TITLE, title)
      .replaceAll(SHELL_DESCRIPTION, description)
      .replaceAll(`noindex, follow, ${SHELL_ROBOTS}`, page.robots)
      .replaceAll(SHELL_URL, canonical)
      .replace(SHELL_MAIN, () => page.mainHtml)
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | ${SITE.name}</title>
<meta name="description" content="${description}">
<meta name="robots" content="${page.robots}">
<link rel="canonical" href="${canonical}">
<style>${FALLBACK_STYLE}</style>
</head>
<body>
<main id="main">${page.mainHtml}</main>
</body>
</html>`
}
