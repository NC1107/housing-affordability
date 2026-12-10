import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

const dialogOf = (page: Page) => page.getByRole('dialog')
const RATE_URL = '**/api/mortgage-rate'
const INCOME = 'Annual income (before tax)'

/** The inputs as the tab stores them, in the same form a share link carries. */
const storedParams = async (page: Page) =>
  new URLSearchParams(await page.evaluate(() => window.sessionStorage.getItem('affordzip:session-inputs') ?? ''))

async function liveRate(page: Page, body: unknown, status = 200) {
  await page.route(RATE_URL, (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }))
}

test.describe('Guided setup first screen', () => {
  test.use({ onboardingSeen: false, startChoice: 'none' })

  test('offers your own numbers or the average American household before any step', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await expect(dialog).toHaveAccessibleName('How do you want to start?')
    await expect(dialog.getByRole('button', { name: /^Use your own numbers/ })).toBeFocused()
    await expect(dialog.getByRole('button', { name: /^Start with an average American household/ })).toBeVisible()
    await expect(dialog).not.toContainText('Step 1 of 4')
    await expect(dialog.getByTestId('average-source')).toContainText('U.S. Census Bureau, American Community Survey 2020-2024')
  })

  test('the average household starts at the Census median income with state tax skipped, and is editable', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByRole('button', { name: /^Start with an average American household/ }).click()
    await expect(dialog.getByRole('heading', { name: 'Your income' })).toBeVisible()
    await expect(dialog.getByLabel(INCOME)).toHaveValue('80,734')
    await expect(dialog.getByLabel('State')).toHaveValue('skip')
    await expect(dialog.getByTestId('average-note')).toContainText('median household income')
    await expect(dialog.getByTestId('take-home-live')).toContainText('/ month')
    await dialog.getByLabel(INCOME).fill('95000')
    await expect(dialog.getByTestId('average-note')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Rent or buy' })).toBeVisible()
  })

  test('the average household reaches the tool behind the dialog', async ({ page }) => {
    await page.goto('/')
    await dialogOf(page).getByRole('button', { name: /^Start with an average American household/ }).click()
    await dialogOf(page).getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(page.getByLabel('Annual income')).toHaveValue('80,734')
  })

  test('Back returns to the first screen and own numbers then starts empty', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByRole('button', { name: /^Start with an average American household/ }).click()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await expect(dialog).toHaveAccessibleName('How do you want to start?')
    await dialog.getByRole('button', { name: /^Use your own numbers/ }).click()
    await expect(dialog.getByLabel(INCOME)).toHaveValue('')
  })
})

test.describe('Guided setup inputs', () => {
  test.use({ onboardingSeen: false })

  test('take-home shows a dash until an income is typed', async ({ page }) => {
    await page.goto('/')
    const takeHome = dialogOf(page).getByTestId('take-home-live')
    await expect(takeHome).toHaveText('-Not calculated yet')
    await expect(takeHome).not.toContainText('Enter your income')
    await dialogOf(page).getByLabel(INCOME).pressSequentially('9')
    await expect(takeHome).toContainText('/ month')
  })

  test('the income groups thousands live while typing, without leaving the field', async ({ page }) => {
    await page.goto('/')
    const income = dialogOf(page).getByLabel(INCOME)
    await income.pressSequentially('1234567')
    await expect(income).toHaveValue('1,234,567')
    await expect(income).toBeFocused()
  })

  test('typing in the middle of a grouped income keeps the caret beside the new figure', async ({ page }) => {
    await page.goto('/')
    const income = dialogOf(page).getByLabel(INCOME)
    await income.pressSequentially('9999')
    await expect(income).toHaveValue('9,999')
    await income.press('Home')
    await income.press('ArrowRight')
    await income.pressSequentially('12')
    await expect(income).toHaveValue('912,999')
    expect(await income.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(3)
  })

  test('dollar fields in the main panel group live too', async ({ page }) => {
    await page.goto('/')
    await dialogOf(page).getByRole('button', { name: 'Skip', exact: true }).click()
    const income = page.getByLabel('Annual income')
    await income.pressSequentially('250000')
    await expect(income).toHaveValue('250,000')
  })

  test('down payment defaults to 20 percent, can be set to zero and shows in the link', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByLabel(INCOME).fill('90000')
    await dialog.getByLabel('State').selectOption('CO')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    const slider = dialog.getByRole('slider', { name: 'Down payment percent' })
    await expect(slider).toHaveValue('20')
    await expect(dialog.getByTestId('down-payment-percent')).toHaveText('20%')
    await slider.fill('0')
    await expect(dialog.getByTestId('down-payment-percent')).toHaveText('0%')
    await expect(dialog).toContainText('Under 20% adds mortgage insurance.')
    await dialog.getByRole('button', { name: 'Skip', exact: true }).click()
    await expect.poll(async () => (await storedParams(page)).get('dp')).toBe('0')
  })

  test('zero down lowers the comfortable price compared with 20 percent down', async ({ page }) => {
    const price = async (path: string) => {
      await page.goto(path)
      await expect(page.getByTestId('verdict')).toContainText('ZIPs', { timeout: 20000 })
      return page.getByTestId('verdict').innerText()
    }
    const twenty = await price('/?inc=90000&fst=CO&dp=20&view=state&state=CO')
    const zero = await price('/?inc=90000&fst=CO&dp=0&view=state&state=CO')
    expect(zero).not.toBe(twenty)
  })

  test('down payment switches between percent and cash on hand in the main panel', async ({ page }) => {
    await page.goto('/?inc=90000&fst=CO&dp=10')
    const field = page.getByTestId('down-payment-field')
    await expect(field.getByRole('slider', { name: 'Down payment percent' })).toHaveValue('10')
    await field.getByRole('button', { name: 'Cash', exact: true }).click()
    const cash = page.getByLabel('Cash for down payment and closing costs')
    await cash.fill('40000')
    await cash.blur()
    await expect(page.getByTestId('down-payment-derived')).toContainText('down payment')
    await expect.poll(async () => (await storedParams(page)).get('cash')).toBe('40000')
    await field.getByRole('button', { name: 'Percent', exact: true }).click()
    await expect(field.getByRole('slider', { name: 'Down payment percent' })).toHaveValue('10')
    await expect.poll(async () => (await storedParams(page)).has('cash')).toBe(false)
  })

  test('More options holds HOA dues and loan term, collapsed by default', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByLabel(INCOME).fill('90000')
    await dialog.getByLabel('State').selectOption('CO')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByLabel('Monthly HOA dues')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'More options' }).click()
    await dialog.getByLabel('Monthly HOA dues').fill('350')
    await dialog.getByRole('button', { name: '15 yr' }).click()
    await dialog.getByRole('button', { name: 'Skip', exact: true }).click()
    await expect.poll(async () => (await storedParams(page)).get('hoa')).toBe('350')
    expect((await storedParams(page)).get('term')).toBe('15')
  })
})

test.describe('Mortgage rate prefill', () => {
  test('uses the live Freddie Mac average with its as-of date and stays editable', async ({ page }) => {
    await liveRate(page, { rate30: 6.87, rate15: 6.1, asOf: '2099-01-07' })
    await page.goto('/?inc=90000&fst=CO')
    const rate = page.getByLabel('Mortgage interest rate')
    await expect(rate).toHaveValue('6.87')
    await expect(page.getByTestId('mortgage-rate-field')).toContainText('Freddie Mac 30-year average, Jan 7, 2099.')
    await rate.fill('5.5')
    await rate.blur()
    await expect.poll(async () => (await storedParams(page)).get('rate')).toBe('5.5')
    await expect(page.getByRole('button', { name: 'Use 6.87%' })).toBeVisible()
    await page.getByRole('button', { name: 'Use 6.87%' }).click()
    await expect(rate).toHaveValue('6.87')
  })

  test('a 15-year loan follows the 15-year average until the rate is edited', async ({ page }) => {
    await liveRate(page, { rate30: 6.87, rate15: 6.1, asOf: '2099-01-07' })
    await page.goto('/?inc=90000&fst=CO')
    const rate = page.getByLabel('Mortgage interest rate')
    await expect(rate).toHaveValue('6.87')
    await page.getByRole('button', { name: '15 yr' }).click()
    await expect(rate).toHaveValue('6.1')
    await expect(page.getByTestId('mortgage-rate-field')).toContainText('Freddie Mac 15-year average')
  })

  test('a rate in the link or typed by the visitor is never replaced by the live one', async ({ page }) => {
    await liveRate(page, { rate30: 6.87, rate15: 6.1, asOf: '2099-01-07' })
    await page.goto('/?inc=90000&fst=CO&rate=5.25')
    const rate = page.getByLabel('Mortgage interest rate')
    await expect(page.getByTestId('mortgage-rate-field')).toContainText('Freddie Mac 30-year average')
    await expect(rate).toHaveValue('5.25')
    await page.getByRole('button', { name: '15 yr' }).click()
    await expect(rate).toHaveValue('5.25')
  })

  test('falls back to the figure shipped with the site when the live source is down', async ({ page }) => {
    await liveRate(page, { error: 'unavailable' }, 502)
    await page.goto('/?inc=90000&fst=CO')
    const rate = page.getByLabel('Mortgage interest rate')
    await expect(page.getByTestId('mortgage-rate-field')).toContainText(/Freddie Mac 30-year average, [A-Z][a-z]{2} \d{1,2}, \d{4}\./)
    const value = Number(await rate.inputValue())
    expect(value).toBeGreaterThan(1)
    expect(value).toBeLessThan(15)
  })

})

test.describe('Mortgage rate in the guided setup', () => {
  test.use({ onboardingSeen: false })

  test('shows the same prefilled rate', async ({ page }) => {
    await liveRate(page, { rate30: 6.87, rate15: 6.1, asOf: '2099-01-07' })
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByLabel(INCOME).fill('90000')
    await dialog.getByLabel('State').selectOption('CO')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByLabel('Mortgage interest rate')).toHaveValue('6.87')
    await expect(dialog).toContainText('Freddie Mac 30-year average, Jan 7, 2099.')
  })
})
