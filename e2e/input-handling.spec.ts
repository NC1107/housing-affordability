import type { BrowserContext, Page } from 'playwright/test'
import { test, expect } from './fixtures'
import { INCOME_LABEL, mapOf, setWorkZip, takeHomeMonthly, wakeMap } from './helpers'

const field = (page: Page) => page.getByLabel(/^Work location/)
const status = (page: Page) => page.getByTestId('work-location-using')
const DC_MATCH = { lat: 38.8977, lon: -77.0365, zip: '20500', matchedAddress: '1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500' }

async function mockGeocode(page: Page, respond: { status: number; body: unknown; delayMs?: number }, seen: string[] = []) {
  await page.route('**/api/geocode**', async (route) => {
    seen.push(new URL(route.request().url()).searchParams.get('address') ?? '')
    if (respond.delayMs) await new Promise((resolve) => setTimeout(resolve, respond.delayMs))
    return route.fulfill({ status: respond.status, contentType: 'application/json', body: JSON.stringify(respond.body) })
  })
  return seen
}

test.describe('Dollar fields', () => {
  test('cents round to whole dollars instead of becoming millions', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel(INCOME_LABEL)
    await income.fill('95,000.50')
    await income.blur()
    await expect(income).toHaveValue('95,001')
  })

  test('k and m suffixes read as thousands and millions', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel(INCOME_LABEL)
    await income.fill('95k')
    await income.blur()
    await expect(income).toHaveValue('95,000')
    await income.fill('1.5m')
    await income.blur()
    await expect(income).toHaveValue('1,500,000')
  })

  test('unreadable entries show an error and keep the last good value', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel(INCOME_LABEL)
    await income.fill('95k')
    await income.blur()
    const before = await takeHomeMonthly(page)
    for (const bad of ['abc', '1e6', '-5', '1,2,3']) {
      await income.fill(bad)
      await income.blur()
      const alert = page.getByRole('alert').filter({ hasText: 'Enter an amount like' })
      await expect(alert).toBeVisible()
      await expect(alert).toContainText('Still using $95,000')
      await expect(income).toHaveAttribute('aria-invalid', 'true')
      await expect(income).toHaveAttribute('aria-describedby', (await alert.getAttribute('id'))!)
      expect(await takeHomeMonthly(page)).toBe(before)
    }
  })

  test('an income over the cap says which income the results still use', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel(INCOME_LABEL)
    await income.fill('95k')
    await income.blur()
    await income.fill('11m')
    await income.blur()
    await expect(page.getByRole('alert').filter({ hasText: 'or less' })).toContainText('Still using $95,000')
  })

  test('the rent field gives the same error', async ({ page }) => {
    await page.goto('/')
    const rent = page.getByLabel(/^Current rent/)
    await rent.fill('abc')
    await rent.blur()
    await expect(page.getByRole('alert').filter({ hasText: 'Enter an amount like' })).toBeVisible()
  })

  test('price filters take k suffixes and flag what they cannot read', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const section = page.getByTestId('search-homes')
    const redfin = section.locator('a[data-site="redfin"]')
    const max = section.getByLabel(/^Max price/)
    await expect(async () => {
      await max.fill('450k')
      await expect(redfin).toHaveAttribute('href', /max-price=450k/, { timeout: 500 })
    }).toPass()
    await max.fill('abc')
    await expect(section.getByRole('alert')).toContainText('Max price')
    await expect(max).toHaveAttribute('aria-invalid', 'true')
    await expect(redfin).toHaveAttribute('href', /max-price=450k/)
  })
})

test.describe('Onboarding hints', () => {
  test.use({ onboardingSeen: false })

  test('income has a placeholder and the state gives a reason Continue waits, with Not sure first', async ({ page }) => {
    await page.goto('/')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel(INCOME_LABEL)).toHaveAttribute('placeholder', 'e.g. 100,000')
    await dialog.getByLabel(INCOME_LABEL).fill('90000')
    await expect(dialog.getByText('Choose your state, or Not sure, to continue.')).toBeVisible()
    const options = await dialog.getByLabel('State').locator('option').allTextContents()
    expect(options[0]).toBe('Choose your state')
    expect(options[1]).toMatch(/^Not sure/)
  })
})

test.describe('Work location text', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test.describe('place names that end in a state name', () => {
    for (const name of ['Fort Washington', 'Port Washington', 'Mount Washington']) {
      test(`${name} is found as a place, not as Washington state`, async ({ page }) => {
        await setWorkZip(page, name)
        await expect(page.getByTestId('work-location-error')).toHaveCount(0)
        const resolved = status(page).filter({ hasText: name })
        const chooser = page.getByTestId('work-location-choices').filter({ hasText: name })
        await expect(resolved.or(chooser)).toBeVisible()
      })
    }
  })

  test('a curly apostrophe reaches the address service as a plain one', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 404, body: { error: 'no-match' } })
    await setWorkZip(page, '1 O’Brien St (Rear) #2, Denver, CO 80202')
    await expect(status(page)).toContainText('Using 80202')
    expect(seen).toEqual(["1 O'Brien St (Rear) #2, Denver, CO 80202"])
  })

  test('a PO box skips the street lookup and says it is not a street address', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 200, body: { lat: 39, lon: -77, zip: '20850', matchedAddress: '123 ROCKVILLE PIKE' } })
    await setWorkZip(page, 'PO Box 123, Rockville, MD 20850')
    await expect(status(page)).toContainText('Using 20850')
    await expect(status(page)).not.toContainText('Matched')
    await expect(page.getByTestId('work-location-notice')).toContainText('PO box is not a street address')
    expect(seen).toEqual([])
  })

  test('a ZIP that has no housing data says it uses the nearest one', async ({ page }) => {
    await mockGeocode(page, { status: 200, body: DC_MATCH })
    await setWorkZip(page, '1600 Pennsylvania Ave NW, Washington DC')
    await expect(status(page)).toContainText('Matched 1600 PENNSYLVANIA')
    await expect(page.getByTestId('work-location-notice')).toHaveText(/^20500 has no housing data, so this uses the nearest ZIP, \d{5}\.$/)
  })

  test('the help tip does not claim the address is never stored', async ({ page }) => {
    const tip = page.getByText(/Filters ZIPs by estimated drive time/)
    await expect(async () => {
      await page.getByRole('button', { name: 'About the work location' }).hover()
      await expect(tip).toBeVisible({ timeout: 500 })
    }).toPass()
    await expect(tip).not.toContainText('never stored')
    await expect(tip).toContainText('cache')
  })

  test('the status region exists from the start, empty, and announces the lookup while it runs', async ({ page }) => {
    await expect(status(page)).toBeAttached()
    await expect(status(page)).toHaveAttribute('role', 'status')
    await expect(status(page)).toBeEmpty()
    await mockGeocode(page, { status: 200, body: { lat: 39.7392, lon: -104.9903, zip: '80202', matchedAddress: '1437 BANNOCK ST' }, delayMs: 800 })
    await setWorkZip(page, '1437 Bannock St, Denver, CO')
    await expect(status(page)).toContainText('Finding')
    await expect(status(page)).toContainText('Using 80202')
  })

  test('a ZIP that is not in the data reports once, not on every blur', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as unknown as { __errors: number }
      w.__errors = 0
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node instanceof HTMLElement && node.dataset.testid === 'work-location-error') w.__errors++
          }
        }
      }).observe(document.body, { childList: true, subtree: true })
    })
    const input = field(page)
    await input.fill('00000')
    await input.blur()
    await expect(page.getByTestId('work-location-error')).toContainText('ZIP 00000 is not in our data')
    for (let i = 0; i < 3; i++) {
      await input.focus()
      await input.blur()
    }
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => (window as unknown as { __errors: number }).__errors)).toBe(1)
  })

  // Going offline before the lazy map chunk arrives crashes the whole page, which is a separate failure from the lookup under test.
  async function settleThenGoOffline(page: Page, context: BrowserContext) {
    await wakeMap(page)
    await expect(mapOf(page).locator('canvas').first()).toBeVisible({ timeout: 30000 })
    await context.setOffline(true)
  }

  test('offline, a city that needs a data file says the connection is the problem', async ({ page, context }) => {
    await setWorkZip(page, 'Denver, CO')
    await expect(status(page)).toContainText('Using 802')
    await settleThenGoOffline(page, context)
    await setWorkZip(page, 'Austin, TX')
    const alert = page.getByTestId('work-location-error')
    await expect(alert).toContainText('offline')
    await expect(alert).not.toContainText('could not place')
    await context.setOffline(false)
    await setWorkZip(page, 'Austin, TX')
    await expect(status(page)).toContainText(/Using 78\d\d\d/)
  })

  test('offline, a street address says the connection is the problem', async ({ page, context }) => {
    await expect(field(page)).toBeVisible()
    await settleThenGoOffline(page, context)
    await setWorkZip(page, '1437 Bannock St')
    await expect(page.getByTestId('work-location-error')).toContainText('offline')
  })
})

test.describe('Disambiguation chips', () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 800 }]) {
    test(`every choice is reachable at ${viewport.width}px and the user's state leads`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.goto('/?inc=100000&fst=OH')
      if (viewport.width < 960) {
        await page.getByRole('region', { name: 'Results panel' }).getByRole('button', { name: /results panel|income field/i }).click()
      }
      await field(page).fill('Springfield')
      await field(page).press('Enter')
      const choices = page.getByTestId('work-location-choices')
      await expect(choices).toBeVisible()
      const buttons = choices.getByRole('button')
      await expect(buttons.first()).toHaveText('Springfield, OH')
      const count = await buttons.count()
      for (let i = 0; i < count; i++) {
        const button = buttons.nth(i)
        // No scrolling here: the choices have to be on screen as soon as they appear.
        const covered = await button.evaluate((el) => {
          const box = el.getBoundingClientRect()
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
          return !(hit === el || el.contains(hit))
        })
        expect(covered, `chip ${i} is covered`).toBe(false)
      }
    })
  }
})
