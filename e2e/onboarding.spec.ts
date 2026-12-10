import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { mapOf as map } from './helpers'

const FLAG = 'affordzip:onboarding-done'

const dialogOf = (page: Page) => page.getByRole('dialog')

async function fillIncome(page: Page, amount: string) {
  const income = dialogOf(page).getByLabel('Annual income (before tax)')
  await income.fill(amount)
  await income.blur()
  await dialogOf(page).getByLabel('State').selectOption('CO')
}

async function continueTo(page: Page, title: string) {
  await dialogOf(page).getByRole('button', { name: 'Continue' }).click()
  await expect(dialogOf(page).getByRole('heading', { name: title })).toBeVisible()
}

/** Walks the four steps with a $90,000 income and no work ZIP, leaving the dialog on "Where you stand". */
async function reachStanding(page: Page) {
  await page.goto('/')
  await fillIncome(page, '90000')
  await dialogOf(page).getByLabel('State').selectOption('CO')
  await continueTo(page, 'Rent or buy')
  await continueTo(page, 'Where do you work?')
  await dialogOf(page).getByRole('button', { name: 'Skip, show everywhere' }).click()
  await expect(dialogOf(page).getByRole('heading', { name: 'Where you stand' })).toBeVisible()
  await expect(dialogOf(page).getByRole('img', { name: /Share of ZIPs/ })).toBeVisible({ timeout: 20000 })
}

test.describe('Onboarding', () => {
  test.use({ onboardingSeen: false })

  test('shows on a fresh visit as a modal dialog with the income field focused and Skip visible', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('aria-modal', 'true')
    await expect(dialog).toHaveAccessibleName('Your income')
    await expect(dialog).toContainText('Step 1 of 4')
    await expect(dialog.getByRole('button', { name: 'Skip', exact: true })).toBeVisible()
    await expect(dialog.getByLabel('Annual income (before tax)')).toBeFocused()
  })

  test('does not show for a share link', async ({ page }) => {
    await page.goto('/?inc=85000&view=state&state=CO')
    await expect(page.getByTestId('verdict')).toContainText('ZIPs', { timeout: 20000 })
    await expect(dialogOf(page)).toHaveCount(0)
  })

  test('Skip closes it, stores only the finished flag and keeps it closed on the next visit', async ({ page }) => {
    await page.goto('/')
    await dialogOf(page).getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(dialogOf(page)).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('affordzip:onboarding-done'))).toBe('1')
    await page.reload()
    await expect(page.getByLabel('Annual income (before tax)')).toBeVisible()
    await expect(dialogOf(page)).toHaveCount(0)
  })

  test('Esc skips from any step', async ({ page }) => {
    await page.goto('/')
    await fillIncome(page, '90000')
    await continueTo(page, 'Rent or buy')
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toHaveCount(0)
    expect(await page.evaluate((flag) => localStorage.getItem(flag), FLAG)).toBe('1')
  })


  test('income and housing choices reach the tool behind it as you type', async ({ page }) => {
    await page.goto('/')
    await fillIncome(page, '90000')
    await expect(dialogOf(page).getByTestId('take-home-live')).toContainText(/\$\d,\d{3} \/ month/)
    await expect(page.locator('#annual-income')).toHaveValue('90,000')
    await continueTo(page, 'Rent or buy')
    await dialogOf(page).getByText('Rent', { exact: true }).click()
    await expect(page.getByRole('button', { name: 'Rent', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })

  test('is operable by keyboard alone, keeps focus inside, and Back returns a step', async ({ page }) => {
    await page.goto('/')
    await expect(dialogOf(page).getByLabel('Annual income (before tax)')).toBeFocused()
    await page.keyboard.type('90000')
    await dialogOf(page).getByLabel('State').selectOption('CO')
    await page.keyboard.press('Tab')
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    await dialogOf(page).getByRole('button', { name: 'Continue' }).focus()
    await page.keyboard.press('Enter')
    await expect(dialogOf(page).getByLabel('Buy a home')).toBeFocused()
    await expect(dialogOf(page)).toContainText('Step 2 of 4')
    await dialogOf(page).getByRole('button', { name: 'Back' }).focus()
    await page.keyboard.press('Enter')
    await expect(dialogOf(page)).toContainText('Step 1 of 4')
  })

  test('the last step shows where you stand, limited to the chosen state', async ({ page }) => {
    await reachStanding(page)
    const dialog = dialogOf(page)
    await expect(dialog).toContainText('Take-home')
    await expect(dialog).toContainText('Comfortable price')
    await expect(dialog).toContainText('Over budget')
    await expect(dialog.getByRole('heading', { name: /in Colorado$/ })).toBeVisible()
    const areas = await dialog.locator('#onb-areas-title + ol li').allInnerTexts()
    expect(areas.length).toBeGreaterThan(0)
    for (const area of areas) expect(area).toMatch(/\b8[01]\d{3}\b|, CO/)
  })

  test('See the map closes it and shows the map', async ({ page }) => {
    await reachStanding(page)
    await dialogOf(page).getByRole('button', { name: 'See the map' }).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(map(page)).toBeVisible()
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    expect(await page.evaluate((flag) => localStorage.getItem(flag), FLAG)).toBe('1')
  })

  test('Search homes opens the ZIP detail of the top area', async ({ page }) => {
    await reachStanding(page)
    const top = (await dialogOf(page).locator('#onb-areas-title + ol li').first().innerText()).match(/\b(\d{5})\b/)![1]
    await dialogOf(page).getByRole('button', { name: 'Search homes' }).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(page.getByTestId('zip-detail')).toContainText(top, { timeout: 20000 })
    await expect(page.getByTestId('zip-detail').getByTestId('search-homes')).toBeVisible()
  })

  test('Compare areas opens the Compare tab', async ({ page }) => {
    await reachStanding(page)
    await dialogOf(page).getByRole('button', { name: 'Compare areas' }).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'Compare' })).toHaveAttribute('aria-selected', 'true')
  })

  test('a work ZIP applies a commute filter behind the dialog and scopes the standing', async ({ page }) => {
    await page.goto('/')
    await fillIncome(page, '120000')
    await continueTo(page, 'Rent or buy')
    await continueTo(page, 'Where do you work?')
    const zip = dialogOf(page).getByLabel(/^Work location/)
    await zip.fill('80202')
    await zip.blur()
    await continueTo(page, 'Where you stand')
    await expect(dialogOf(page).getByRole('heading', { name: /within 45 minutes of 80202/ })).toBeVisible({ timeout: 20000 })
    await dialogOf(page).getByRole('button', { name: 'See the map' }).click()
    await expect(map(page)).toHaveAttribute('data-reach-count', /^[1-9]\d*$/, { timeout: 20000 })
    await expect(page.getByLabel(/^Work location/)).toHaveValue('80202')
  })

  test('Redo guided setup replaces the big button once it was skipped, in the same session', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Start guided setup' })).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Redo guided setup' })).toHaveCount(0)
    await dialogOf(page).getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Start guided setup' })).toHaveCount(0)
    const redo = page.getByRole('button', { name: 'Redo guided setup' })
    expect((await redo.boundingBox())!.height).toBeLessThan(32)
    await redo.click()
    await expect(dialogOf(page)).toBeVisible()
    await expect(dialogOf(page).getByRole('heading', { name: 'Your income' })).toBeVisible()
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 800 }, hasTouch: true })

    test('fits the screen, and Redo guided setup lives in the Options tab', async ({ page }) => {
      await page.goto('/')
      const box = (await dialogOf(page).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
      expect(box.y + box.height).toBeLessThanOrEqual(800)
      await dialogOf(page).getByRole('button', { name: 'Skip', exact: true }).click()
      await page.getByRole('region', { name: 'Results panel' }).getByRole('button', { name: /results panel|income field/i }).click()
      await page.getByRole('tab', { name: 'Options' }).click()
      await page.getByRole('button', { name: 'Redo guided setup' }).click()
      await expect(dialogOf(page)).toBeVisible()
    })
  })
})

test.describe('Onboarding first screen', () => {
  test.use({ onboardingSeen: false, startChoice: 'none' })

  test('asks for an income before moving on', async ({ page }) => {
    await page.goto('/')
    await dialogOf(page).getByRole('button', { name: /^Use your own numbers/ }).click()
    await dialogOf(page).getByRole('button', { name: 'Continue' }).click({ force: true })
    await expect(dialogOf(page).getByRole('alert')).toContainText('Enter your income')
    await expect(dialogOf(page).getByRole('heading', { name: 'Your income' })).toBeVisible()
  })
})
