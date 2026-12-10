import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { wakeMap } from './helpers'

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const THEMES = ['light', 'dark'] as const

async function expectNoViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`)
  expect(summary, `axe violations in ${label}`).toEqual([])
}

async function settle(page: Page) {
  await expect(page.getByTestId('map')).toHaveAttribute('data-map-ready', 'true', { timeout: 30000 })
}

for (const theme of THEMES) {
  test.describe(`axe in the ${theme} theme`, () => {
    test.use({ colorScheme: theme })
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((value) => window.localStorage.setItem('affordzip-theme', value), theme)
      await page.emulateMedia({ reducedMotion: 'reduce' })
    })

    test('home without an income', async ({ page }) => {
      await page.goto('/')
      await wakeMap(page)
      await settle(page)
      await expectNoViolations(page, 'home')
    })

    test('home with an income and the national ranking', async ({ page }) => {
      await page.goto('/?inc=85000')
      await expect(page.getByTestId('verdict')).toContainText('ZIPs', { timeout: 20000 })
      await expectNoViolations(page, 'home with income')
      await page.getByRole('tab', { name: 'ZIPs' }).click()
      await expectNoViolations(page, 'national ZIPs tab')
    })

    test('state view, summary and ZIPs tabs', async ({ page }) => {
      await page.goto('/?inc=150000&view=state&state=CO')
      await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
      await settle(page)
      await expectNoViolations(page, 'state summary')
      await page.getByRole('tab', { name: 'ZIPs' }).click()
      await expectNoViolations(page, 'state ZIPs')
      await page.getByRole('tab', { name: 'Compare' }).click()
      await expectNoViolations(page, 'state compare')
    })

    test('compare with five ZIPs and a tab badge', async ({ page }) => {
      await page.goto('/?inc=150000&view=state&state=CO&cur=80203&rent=1800&cmp=80202,80301,81063,80905')
      await settle(page)
      await page.getByRole('tab', { name: /^Compare/ }).click()
      await expect(page.getByTestId('compare-table').locator('tbody tr')).toHaveCount(5)
      await expectNoViolations(page, 'populated compare')
    })

    test('state view with the legend open', async ({ page }) => {
      await page.goto('/?inc=150000&view=state&state=CO')
      await settle(page)
      await page.getByRole('region', { name: 'Map legend' }).getByRole('button').click()
      await expectNoViolations(page, 'legend open')
    })

    test('ZIP detail', async ({ page }) => {
      await page.goto('/?inc=150000&rent=1800&view=zip&state=CO&zip=80202')
      await expect(page.getByTestId('zip-detail')).toContainText('80202', { timeout: 20000 })
      await settle(page)
      await expectNoViolations(page, 'ZIP detail')
      await page.getByTestId('break-even').getByRole('button', { name: 'About the break-even estimate' }).click()
      await expect(page.getByRole('tooltip')).toContainText('Assumptions')
      await expectNoViolations(page, 'ZIP detail with the break-even tip open')
    })

    test('full table dialog', async ({ page }) => {
      await page.goto('/?inc=150000&view=state&state=CO')
      await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
      await page.getByRole('tab', { name: 'ZIPs' }).click()
      await page.getByRole('button', { name: 'Full table' }).click()
      await expect(page.getByRole('dialog').locator('tbody tr').first()).toBeVisible()
      await expectNoViolations(page, 'full table')
    })

    test.describe('drawer at 1024px', () => {
      test.use({ viewport: { width: 1024, height: 800 } })

      test('closed and open', async ({ page }) => {
        await page.goto('/?inc=150000&view=state&state=CO')
        await settle(page)
        await expectNoViolations(page, 'drawer closed')
        await page.getByRole('button', { name: /Area/ }).first().click()
        await expect(page.locator('#area-drawer')).not.toHaveAttribute('inert', '')
        await expectNoViolations(page, 'drawer open')
      })
    })

    test.describe('phone sheet at 390px', () => {
      test.use({ viewport: { width: 390, height: 800 }, hasTouch: true })
      const handle = (page: Page) => page.getByRole('region', { name: 'Results panel' }).getByRole('button', { name: /results panel|income field/i })

      test('peek, half and full', async ({ page }) => {
        await page.goto('/?inc=150000&view=state&state=CO')
        await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
        await expectNoViolations(page, 'sheet peek')
        await handle(page).click()
        await expect(page.getByRole('region', { name: 'Results panel' })).toHaveAttribute('data-snap', 'half')
        await expectNoViolations(page, 'sheet half, You tab')
        await page.getByRole('tab', { name: 'Areas' }).click()
        await expectNoViolations(page, 'sheet half, Areas tab')
        await page.getByRole('tab', { name: 'Options' }).click()
        await expectNoViolations(page, 'sheet half, Options tab')
        await page.getByRole('tab', { name: 'Areas' }).click()
        await handle(page).click()
        await expect(page.getByRole('region', { name: 'Results panel' })).toHaveAttribute('data-snap', 'full')
        await expectNoViolations(page, 'sheet full')
      })
    })

    test.describe('onboarding dialog', () => {
      test.use({ onboardingSeen: false })

      test('every step', async ({ page }) => {
        await page.goto('/')
        const dialog = page.getByRole('dialog')
        await expect(dialog).toBeVisible()
        await expectNoViolations(page, 'onboarding step 1')
        await dialog.getByLabel('Annual income (before tax)').fill('90000')
        // aria-disabled until a state is chosen, but pressing it still explains why.
        await dialog.getByRole('button', { name: 'Continue' }).click({ force: true })
        await expect(dialog.getByRole('alert')).toContainText('Choose your state')
        await expectNoViolations(page, 'onboarding step 1 with the state error')
        await dialog.getByLabel('State').selectOption('CO')
        await dialog.getByRole('button', { name: 'Continue' }).click()
        await expectNoViolations(page, 'onboarding step 2')
        await dialog.getByRole('button', { name: 'Continue' }).click()
        await expectNoViolations(page, 'onboarding step 3')
        await dialog.getByRole('button', { name: 'Skip, show everywhere' }).click()
        await expect(dialog.getByRole('img', { name: /Share of ZIPs/ })).toBeVisible({ timeout: 20000 })
        await expectNoViolations(page, 'onboarding step 4')
      })
    })
  })
}
