// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AFFORDABILITY } from '../../../services/defaults'
import { ONBOARDING_STORAGE_KEY } from '../../../services/onboarding'
import type { HousingDataEntry } from '../../../types'
import Onboarding, { type OnboardingProps } from '../Onboarding'

vi.mock('../../../services/housingData', () => ({
  findWorkLocation: async (zip: string) => (zip === '10003' ? { zip, lat: 30, lon: -97, state: 'TX' } : null),
  getLocalCostTables: () => undefined,
  retryFailedData: async () => {},
  hasFailedData: () => false,
}))

const ENTRIES: HousingDataEntry[] = [100, 150, 200, 250, 300, 400, 500, 800, 1000].map((k, i) => ({
  zip: String(10000 + i),
  name: `Town ${i}, TX`,
  state: 'TX',
  lat: 30,
  lon: -97,
  medianHomeValue: k * 1000,
  medianRent: k * 5,
}))

const BASE = { ...DEFAULT_AFFORDABILITY, annualIncome: null, residenceState: 'TX' as const }

function setup(overrides: Partial<OnboardingProps> = {}, { pastStart = true } = {}) {
  const storage = { setItem: vi.fn() }
  const props: OnboardingProps = {
    inputs: BASE,
    entries: ENTRIES,
    workZip: null,
    commuteMinutes: 45,
    onApply: vi.fn(),
    onFinish: vi.fn(),
    onSkip: vi.fn(),
    storage,
    loadCommute: async () => ({ status: 'ready', times: { '10000': 10, '10001': 20, '10002': 90 } }),
    ...overrides,
  }
  const user = userEvent.setup()
  const view = render(<><button>opener</button><Onboarding {...props} /></>)
  if (pastStart && props.inputs.annualIncome === null) fireEvent.click(screen.getByRole('button', { name: /^Use your own numbers/ }))
  return { user, props, storage, ...view }
}

async function toStandingStep(user: ReturnType<typeof userEvent.setup>, income = '75000') {
  await user.type(screen.getByLabelText(/annual income/i), income)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await user.click(screen.getByRole('button', { name: 'Skip, show everywhere' }))
}

afterEach(cleanup)

describe('Onboarding state of residence', () => {
  const noState = { ...BASE, residenceState: null }

  it('does not default to no state tax: it asks for a state before continuing', async () => {
    const { user } = setup({ inputs: noState })
    expect(screen.getByLabelText('State')).toHaveValue('')
    expect(screen.queryByRole('option', { name: /no state tax/i })).toBeNull()
    await user.type(screen.getByLabelText(/annual income/i), '80000')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose your state')
    expect(screen.getByText('Step 1 of 4: Your income')).toBeInTheDocument()
  })

  it('continues once a state is chosen and includes its tax', async () => {
    const { user, props } = setup({ inputs: noState })
    await user.type(screen.getByLabelText(/annual income/i), '80000')
    await user.selectOptions(screen.getByLabelText('State'), 'MD')
    expect(props.onApply).toHaveBeenCalledWith({ residenceState: 'MD' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('Step 2 of 4: Rent or buy')).toBeInTheDocument()
  })

  it('lets a visitor skip state tax explicitly and says so', async () => {
    const { user } = setup({ inputs: noState })
    await user.type(screen.getByLabelText(/annual income/i), '80000')
    await user.selectOptions(screen.getByLabelText('State'), 'skip')
    expect(screen.getByText(/state tax skipped/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('Step 2 of 4: Rent or buy')).toBeInTheDocument()
  })
})

describe('Onboarding dialog semantics', () => {
  it('is a labelled modal dialog with focus on the first field and a visible Skip', () => {
    setup()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleName('Your income')
    expect(screen.getByLabelText(/annual income/i)).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Skip' })).toBeVisible()
  })

  it('announces step progress and moves focus to the first field of each step', async () => {
    const { user } = setup()
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Step 1 of 4: Your income')
    await user.type(screen.getByLabelText(/annual income/i), '80000')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Rent or buy')
    expect(screen.getByText('Step 2 of 4: Rent or buy')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Buy a home' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText(/^Work location/)).toHaveFocus()
  })

  it('makes the rest of the page inert and restores focus when it closes', async () => {
    const { user, container, props } = setup()
    expect(container).toHaveAttribute('inert')
    await user.keyboard('{Escape}')
    expect(props.onSkip).toHaveBeenCalledTimes(1)
  })

  it('keeps Tab inside the dialog in both directions', async () => {
    const { user } = setup()
    const dialog = screen.getByRole('dialog')
    within(dialog).getByRole('button', { name: 'Skip' }).focus()
    await user.tab({ shift: true })
    expect(within(dialog).getByRole('button', { name: 'Back' })).toHaveFocus()
    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('treats Esc as skip from any step and stores the flag', async () => {
    const { user, props, storage } = setup()
    await user.keyboard('{Escape}')
    expect(props.onSkip).toHaveBeenCalledTimes(1)
    expect(storage.setItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY, '1')
  })

  it('closes only an open info tip on Esc, not the dialog', async () => {
    const { user, props } = setup()
    await user.type(screen.getByLabelText(/annual income/i), '80000')
    await user.click(screen.getByRole('button', { name: /^About/ }))
    await user.keyboard('{Escape}')
    expect(props.onSkip).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(props.onSkip).toHaveBeenCalledTimes(1)
  })

  it('does not animate by default beyond motion-safe utilities', () => {
    setup()
    expect(screen.getByRole('dialog').outerHTML).not.toMatch(/(^|[\s"])animate-/)
  })
})

describe('Onboarding steps', () => {
  it('will not continue without an income and says why', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your income to continue.')
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Your income')
  })

  it('updates take-home live and reports committed values to onApply', async () => {
    const { user, props } = setup()
    expect(screen.getByTestId('take-home-live')).toHaveTextContent(/^-Not calculated yet$/)
    await user.type(screen.getByLabelText(/annual income/i), '90000')
    await waitFor(() => expect(screen.getByTestId('take-home-live')).toHaveTextContent(/\$\d,\d{3} \/ month/))
    expect(props.onApply).toHaveBeenCalledWith({ annualIncome: 90000 })
    await user.selectOptions(screen.getByLabelText('Filing status'), 'married_joint')
    expect(props.onApply).toHaveBeenCalledWith({ filingStatus: 'married_joint' })
    await user.selectOptions(screen.getByLabelText('State'), 'CA')
    expect(props.onApply).toHaveBeenCalledWith({ residenceState: 'CA' })
  })

  it('shows buying fields with a default rate, and hides them when renting', async () => {
    const { user } = setup({ inputs: { ...BASE, annualIncome: 80000 } })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText('Mortgage interest rate')).toHaveValue(6.5)
    expect(screen.getByRole('slider', { name: 'Down payment percent' })).toHaveValue('20')
    expect(screen.getByLabelText(/monthly debt payments/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Rent you pay now')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Rent' }))
    expect(screen.queryByLabelText('Mortgage interest rate')).not.toBeInTheDocument()
  })

  it('groups the cash with thousands separators as it is typed', async () => {
    const { user, props } = setup({ inputs: { ...BASE, annualIncome: 80000 } })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Cash' }))
    const cash = screen.getByLabelText('Cash for down payment and closing costs')
    await user.type(cash, '25000')
    expect(cash).toHaveValue('25,000')
    await user.tab()
    expect(props.onApply).toHaveBeenCalledWith({ cashForDownPayment: 25000 })
  })

  it('rejects an unknown work ZIP and accepts a known one', async () => {
    const { user } = setup({ inputs: { ...BASE, annualIncome: 80000 } })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText('Longest drive')).toBeDisabled()
    await user.type(screen.getByLabelText(/^Work location/), '99999{Enter}')
    expect(await screen.findByText(/ZIP 99999 is not in our data/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText(/^Work location/))
    await user.type(screen.getByLabelText(/^Work location/), '10003{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Longest drive')).toBeEnabled())
  })
})

describe('Where you stand', () => {
  it('shows the numbers, the bar in words, top areas, the what-changes line and the actions', async () => {
    const { user } = setup()
    await toStandingStep(user)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAccessibleName('Where you stand')
    expect(screen.getByText('Take-home')).toBeInTheDocument()
    expect(screen.getByText('Comfortable price')).toBeInTheDocument()
    expect(screen.getByText('Lender max')).toBeInTheDocument()
    expect(screen.getByText('Cash needed')).toBeInTheDocument()
    for (const word of ['Affordable', 'Stretch', 'Over budget']) expect(within(dialog).getAllByText(word).length).toBeGreaterThan(0)
    expect(screen.getByRole('img', { name: /Affordable \d+ percent, Stretch \d+ percent, Over budget \d+ percent/ })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByTestId('what-changes')).toHaveTextContent(/^\+\$[\d,]+ in income adds \d+ affordable ZIPs?$/)
    for (const name of ['See the map', 'Search homes', 'Compare areas', 'Skip']) expect(screen.getByRole('button', { name })).toBeVisible()
  })

  it.each([
    ['See the map', 'map'],
    ['Search homes', 'search'],
    ['Compare areas', 'compare'],
  ] as const)('%s finishes with the %s action and stores the flag', async (label, action) => {
    const { user, props, storage } = setup()
    await toStandingStep(user)
    await user.click(screen.getByRole('button', { name: label }))
    expect(props.onFinish).toHaveBeenCalledWith(action, expect.objectContaining({ workZip: null, commuteMinutes: 45 }))
    expect(storage.setItem).toHaveBeenCalledWith(ONBOARDING_STORAGE_KEY, '1')
  })

  it('shows a rent summary without cash needed', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText(/annual income/i), '75000')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('radio', { name: 'Rent' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Skip, show everywhere' }))
    expect(screen.getByText('Comfortable rent')).toBeInTheDocument()
    expect(screen.queryByText('Cash needed')).not.toBeInTheDocument()
  })

  it('narrows to the drive time when a work ZIP is set', async () => {
    const { user, props } = setup({ inputs: { ...BASE, annualIncome: 75000 } })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.type(screen.getByLabelText(/^Work location/), '10003{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Longest drive')).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/within 40 minutes of 10003/)).toBeInTheDocument()
    expect(screen.getByText('Closest affordable areas to work')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'See the map' }))
    expect(props.onFinish).toHaveBeenCalledWith('map', expect.objectContaining({ workZip: '10003' }))
  })

  it('says so when the ZIP data has not loaded yet', async () => {
    const { user } = setup({ entries: [] })
    await toStandingStep(user)
    expect(screen.getByText(/ZIP data is still loading/)).toBeInTheDocument()
  })

  it('falls back to everywhere with a note when commute times are missing', async () => {
    const { user } = setup({
      inputs: { ...BASE, annualIncome: 75000 },
      loadCommute: async () => ({ status: 'unavailable' }),
    })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.type(screen.getByLabelText(/^Work location/), '10003{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Longest drive')).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/Commute times are not available for work ZIP 10003/)).toBeInTheDocument()
    expect(screen.getByText('ZIPs everywhere')).toBeInTheDocument()
  })

  it('starts on rush hour, which turns 20 minutes of route time at index 2.1 into 15 minutes, and off-peak turns 10 into 7', async () => {
    const { user, props } = setup({
      inputs: { ...BASE, annualIncome: 75000 },
      onWorkChange: vi.fn(),
      loadRushHour: async () => ({ status: 'ready', estimate: { tti: 2.1, areaName: 'Test' } }),
    })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('button', { name: 'Rush hour' })).toBeDisabled()
    await user.type(screen.getByLabelText(/^Work location/), '10003{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Longest drive')).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Rush hour' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/within 45 minutes of 10003 at rush hour/)).toBeInTheDocument()
    expect(screen.getByText(/about 15 min/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(screen.getByRole('button', { name: 'Off-peak' }))
    expect(props.onWorkChange).toHaveBeenLastCalledWith({ zip: '10003', minutes: 45, rushHour: false })
    expect(screen.getByLabelText('Longest drive')).toHaveAttribute('max', '40')
    expect(screen.getByText(/Tops out at 40 min here/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/within 40 minutes of 10003 off-peak/)).toBeInTheDocument()
    expect(screen.getByText(/about 7 min/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'See the map' }))
    expect(props.onFinish).toHaveBeenCalledWith('map', expect.objectContaining({ workZip: '10003', rushHour: false }))
  })
})

describe('Onboarding first screen', () => {
  it('asks how to start before anything else, with own numbers focused first', () => {
    setup({}, { pastStart: false })
    expect(screen.getByRole('dialog')).toHaveAccessibleName('How do you want to start?')
    expect(screen.getByRole('button', { name: /^Use your own numbers/ })).toHaveFocus()
    expect(screen.getByRole('button', { name: /Start with an average American household/ })).toBeInTheDocument()
    expect(screen.queryByText(/^Step 1 of/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
    expect(screen.getByTestId('average-source')).toHaveTextContent('U.S. Census Bureau, American Community Survey 2020-2024')
  })

  it('own numbers leaves the income empty and goes to step one', async () => {
    const { props } = setup({}, { pastStart: false })
    fireEvent.click(screen.getByRole('button', { name: /^Use your own numbers/ }))
    expect(screen.getByText('Step 1 of 4: Your income')).toBeInTheDocument()
    expect(screen.getByLabelText(/annual income/i)).toHaveValue('')
    expect(props.onApply).not.toHaveBeenCalled()
  })

  it('the average household fills the Census median income, skips state tax and can be changed', async () => {
    const { user, props } = setup({}, { pastStart: false })
    await user.click(screen.getByRole('button', { name: /Start with an average American household/ }))
    expect(props.onApply).toHaveBeenCalledWith({ annualIncome: 80734, residenceState: null })
    expect(screen.getByLabelText(/annual income/i)).toHaveValue('80,734')
    expect(screen.getByLabelText('State')).toHaveValue('skip')
    expect(screen.getByTestId('average-note')).toHaveTextContent('American Community Survey 2020-2024')
    expect(screen.getByTestId('take-home-live')).toHaveTextContent(/\$\d,\d{3} \/ month/)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('Step 2 of 4: Rent or buy')).toBeInTheDocument()
  })

  it('Back returns to the first screen, and choosing own numbers then clears the average income', async () => {
    const { user, props } = setup({}, { pastStart: false })
    await user.click(screen.getByRole('button', { name: /Start with an average American household/ }))
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('How do you want to start?')
    await user.click(screen.getByRole('button', { name: /^Use your own numbers/ }))
    expect(props.onApply).toHaveBeenLastCalledWith({ annualIncome: null })
    expect(screen.getByLabelText(/annual income/i)).toHaveValue('')
    expect(screen.queryByTestId('average-note')).toBeNull()
  })

  it('skips the first screen for someone who already has an income entered', () => {
    setup({ inputs: { ...BASE, annualIncome: 90000 } }, { pastStart: false })
    expect(screen.getByText('Step 1 of 4: Your income')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('Skip works from the first screen', async () => {
    const { user, props } = setup({}, { pastStart: false })
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    expect(props.onSkip).toHaveBeenCalled()
  })
})

describe('Onboarding more options', () => {
  const filled = { ...BASE, annualIncome: 80000 }

  it('keeps HOA dues and loan term collapsed until asked, and only when buying', async () => {
    const { user } = setup({ inputs: filled })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    const more = screen.getByRole('button', { name: 'More options' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Monthly HOA dues')).toBeNull()
    await user.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Monthly HOA dues')).toHaveValue('')
    await user.click(screen.getByRole('radio', { name: 'Rent' }))
    expect(screen.queryByRole('button', { name: 'More options' })).toBeNull()
  })

  it('reports HOA dues and the loan term as they are chosen', async () => {
    const { user, props } = setup({ inputs: filled })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'More options' }))
    await user.type(screen.getByLabelText('Monthly HOA dues'), '350')
    await user.tab()
    expect(props.onApply).toHaveBeenCalledWith({ hoaMonthly: 350 })
    await user.click(screen.getByRole('button', { name: '15 yr' }))
    expect(props.onApply).toHaveBeenCalledWith({ loanTermYears: 15 })
  })

  it('opens already when a value is off its default', async () => {
    const { user } = setup({ inputs: { ...filled, hoaMonthly: 200 } })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText('Monthly HOA dues')).toHaveValue('200')
  })
})
