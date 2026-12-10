import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { wakeMap } from './helpers'

const map = (page: Page) => page.getByTestId('map')
const WIDE = { width: 1440, height: 900 }
const MEDIUM = { width: 1024, height: 900 }
const PHONE = { width: 390, height: 800 }

async function box(page: Page, name: string | RegExp) {
  const b = await page.getByRole('region', { name, exact: true }).first().boundingBox()
  expect(b, String(name)).not.toBeNull()
  return b!
}

test.describe('Desktop three columns', () => {
  test.use({ viewport: WIDE })

  test('shows a 320px You column, the map and a 360px Area column with tabs', async ({ page }) => {
    await page.goto('/?inc=85000')
    const you = await page.getByRole('region', { name: 'You', exact: true }).boundingBox()
    expect(Math.round(you!.width)).toBe(320)
    const area = await box(page, 'Area')
    expect(Math.round(area.width)).toBe(360)
    const tabs = page.getByRole('tablist', { name: 'Area views' }).getByRole('tab')
    await expect(tabs).toHaveText(['Summary', 'ZIPs', 'Compare'])
    await expect(page.getByTestId('verdict')).toContainText('ZIPs', { timeout: 20000 })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('AffordZip')
    expect(await page.getByRole('main').count()).toBe(1)
  })

  test('the first view has no placeholder income and prompts for one', async ({ page }) => {
    await page.goto('/')
    await wakeMap(page)
    await expect(page.getByLabel('Annual income (before tax)')).toHaveValue('')
    await expect(page.getByTestId('map-empty-state')).toContainText('Enter your annual income', { timeout: 20000 })
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth', { timeout: 20000 })
    await expect(page.getByRole('region', { name: 'Map legend' })).toHaveCount(0)
  })

  test('selecting a ZIP fills the right column instead of a popup, and Back restores the list focus', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await page.getByLabel('Sort by').selectOption({ label: 'ZIP code' })
    const row = page.locator('[data-zip-row]').first()
    const zip = (await row.getAttribute('data-zip-row'))!
    await row.click()
    const detail = page.getByTestId('zip-detail')
    await expect(detail).toContainText(zip)
    await expect(page.getByRole('heading', { name: zip, exact: true })).toBeFocused()
    await expect(page.locator('.maplibregl-popup')).toHaveCount(0)
    await page.getByRole('button', { name: /Back to ZIPs/ }).click()
    await expect(detail).toHaveCount(0)
    await expect(page.locator(`[data-zip-row="${zip}"]`)).toBeFocused()
  })

  test('the legend is a collapsed chip at the bottom left of the map', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    const legend = page.getByRole('region', { name: 'Map legend' })
    const toggle = legend.getByRole('button')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false', { timeout: 20000 })
    const mapBox = (await map(page).boundingBox())!
    const chip = (await toggle.boundingBox())!
    expect(chip.x - mapBox.x).toBeLessThan(20)
    expect(mapBox.y + mapBox.height - (chip.y + chip.height)).toBeLessThan(20)
    await toggle.click()
    await expect(legend).toContainText('Over budget')
    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })
})

test.describe('ZIP search', () => {
  test.use({ viewport: WIDE })

  test('jumps to a ZIP by code and by place name', async ({ page }) => {
    await page.goto('/?inc=150000')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('80202')
    await expect(page.getByRole('option', { name: /80202/ })).toBeVisible({ timeout: 20000 })
    await search.press('Enter')
    await expect(page.getByTestId('zip-detail')).toContainText('80202')
    await expect(page.getByRole('navigation', { name: 'Map location' })).toContainText('Colorado')
    await search.fill('Boulder')
    await page.getByRole('option').first().click()
    await expect(page.getByTestId('zip-detail')).toContainText('Boulder')
  })

  test('says so when nothing matches', async ({ page }) => {
    await page.goto('/?inc=150000')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await search.fill('Zzzzzz')
    await expect(page.getByText('No ZIP matches')).toBeVisible()
  })
})

test.describe('Rent vs buy and current ZIP', () => {
  test.use({ viewport: WIDE })

  test('the ZIP card compares buying with the current rent and the ZIP median rent', async ({ page }) => {
    await page.goto('/?inc=150000&rent=1800&view=zip&state=CO&zip=80202')
    await expect(page.getByTestId('vs-current-rent')).toContainText('your current rent ($1,800)', { timeout: 20000 })
    await expect(page.getByTestId('vs-zip-rent')).toContainText('ZIP median rent')
  })

  test('the ZIP card says when buying beats renting and lists the assumptions with a link to the methodology', async ({ page }) => {
    await page.goto('/?inc=150000&rent=1800&view=zip&state=CO&zip=80202')
    const line = page.getByTestId('break-even')
    await expect(line).toContainText(/Buying beats renting after about \d+ (?:months?|years)|Renting stays cheaper for 15\+ years/, { timeout: 20000 })
    await line.getByRole('button', { name: 'About the break-even estimate' }).click()
    const tip = page.getByRole('tooltip')
    await expect(tip).toContainText('Assumptions')
    await expect(tip).toContainText(/rent \+3.5%.*selling costs 7%/)
    await expect(tip.getByRole('link', { name: /How it works/ })).toHaveAttribute('href', '/methodology#break-even')
  })

  test('the summary says when buying beats renting, without needing a current rent', async ({ page }) => {
    await page.goto('/?inc=150000')
    await expect(page.getByTestId('summary-break-even')).toContainText(/Buying beats renting after about \d+ (?:months?|years)|Renting stays cheaper for 15\+ years/, { timeout: 20000 })
  })

  test('the break-even line shows a dash when the cash cannot close the purchase', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202&cash=1000')
    await expect(page.getByTestId('break-even')).toContainText('Buying vs renting: -', { timeout: 20000 })
  })

  test('the summary compares the comfortable price with the current rent', async ({ page }) => {
    await page.goto('/?inc=150000&rent=1800')
    await expect(page.getByTestId('summary-rent-vs-buy')).toContainText('your current rent', { timeout: 20000 })
  })

  test('typing a current rent and a current ZIP pins the ZIP in the list and the Compare tab', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await page.getByLabel(/Current rent/).fill('1900')
    await page.getByLabel('My current ZIP').fill('80203')
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const first = page.getByRole('list', { name: 'ZIP codes' }).getByRole('listitem').first()
    await expect(first).toContainText('80203', { timeout: 20000 })
    await expect(first).toContainText('Your ZIP')
    await page.getByRole('tab', { name: 'Compare' }).click()
    const compared = page.getByRole('table', { name: /Compared ZIPs/ })
    await expect(compared).toContainText('80203')
    await expect(compared).toContainText('Vs your rent')
  })

  test('adding a ZIP to compare lists it next to the current ZIP', async ({ page }) => {
    await page.goto('/?inc=150000&cur=80203&view=zip&state=CO&zip=80202')
    await page.getByRole('button', { name: 'Add to compare' }).click()
    await page.getByRole('button', { name: /Back to/ }).click()
    await page.getByRole('tab', { name: 'Compare' }).click()
    const compared = page.getByRole('table', { name: /Compared ZIPs/ })
    await expect(compared).toContainText('80202')
    await expect(compared).toContainText('80203')
  })
})

test.describe('Tablet drawer', () => {
  test.use({ viewport: MEDIUM })

  test('the Area column is a drawer that opens on a state pick, closes, and comes back from the Results button', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    const drawer = page.locator('#area-drawer')
    await wakeMap(page)
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await expect(drawer).not.toHaveAttribute('inert', '')
    await expect(drawer.getByRole('tab', { name: 'ZIPs' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveAttribute('inert', '')
    const results = page.locator('button[aria-controls="area-drawer"]')
    await expect(results).toBeVisible()
    await expect(results).toBeFocused()
    await results.click()
    await expect(drawer).not.toHaveAttribute('inert', '')
    await expect(results).toBeHidden()
  })

  test('the map is re-centred on the part the drawer leaves visible', async ({ page }) => {
    await page.goto('/?inc=150000')
    await wakeMap(page)
    await expect(map(page)).toHaveAttribute('data-inset-right', '0')
    await page.locator('button[aria-controls="area-drawer"]').click()
    await expect(map(page)).toHaveAttribute('data-inset-right', '360')
  })
})

test.describe('Phone sheet', () => {
  test.use({ viewport: PHONE, hasTouch: true })
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  const sheet = (page: Page) => page.getByRole('region', { name: 'Results panel' })
  const handle = (page: Page) => sheet(page).getByRole('button', { name: /results panel|income field/i })

  test('starts at peek with a one-line verdict and inert content', async ({ page }) => {
    await page.goto('/?inc=85000')
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek')
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 20000 })
    await expect(page.getByLabel('Annual income (before tax)')).toBeHidden()
  })

  test('the handle steps through half and full, and Escape returns to peek with focus on the handle', async ({ page }) => {
    await page.goto('/?inc=85000')
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(page.getByRole('tablist', { name: 'Panel sections' }).getByRole('tab')).toHaveText(['You', 'Areas', 'Options'])
    await expect(page.getByLabel('Annual income (before tax)')).toBeVisible()
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek')
    await expect(handle(page)).toBeFocused()
  })

  test('dragging the handle changes the snap, dragging the content does not', async ({ page }) => {
    await page.goto('/?inc=85000')
    const grip = (await handle(page).boundingBox())!
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 10)
    await page.mouse.down()
    await page.mouse.move(grip.x + grip.width / 2, grip.y - 250, { steps: 8 })
    await page.waitForTimeout(200)
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await page.getByLabel('Annual income (before tax)').scrollIntoViewIfNeeded()
    // A label rather than a field, since focusing a text field on a touch screen deliberately lifts the sheet.
    const content = (await page.getByText('Looking to', { exact: true }).boundingBox())!
    await page.mouse.move(content.x + 10, content.y + 5)
    await page.mouse.down()
    await page.mouse.move(content.x + 10, content.y + 250, { steps: 6 })
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
  })

  test('a fast upward fling from half goes to full, and focusing a text field on a touch screen lifts the sheet', async ({ page }) => {
    await page.goto('/?inc=85000')
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    // The sheet still slides for 300ms after the snap attribute changes, and a grip measured mid-slide makes the fling too slow to count.
    let previousTop = -1
    await expect.poll(async () => {
      const top = (await handle(page).boundingBox())!.y
      const settled = top === previousTop
      previousTop = top
      return settled
    }).toBe(true)
    // Playwright's mouse waits on a round trip per move, so a busy machine stretches the gesture until it no longer reads as a fling; timing it inside the page keeps it fast.
    await handle(page).evaluate(async (grip) => {
      const box = grip.getBoundingClientRect()
      const x = box.x + box.width / 2
      const y = box.y + 10
      const fire = (target: EventTarget, type: string, clientY: number) =>
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: x, clientY }))
      fire(grip, 'pointerdown', y)
      for (let step = 1; step <= 4; step++) {
        await new Promise((resolve) => setTimeout(resolve, 10))
        fire(window, 'pointermove', y - 25 * step)
      }
      fire(window, 'pointerup', y - 100)
    })
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')
    await page.keyboard.press('Escape')
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await page.getByLabel('Annual income (before tax)').focus()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')
  })

  test('picking a state drops the sheet to peek and a ZIP opens a half-height ZIP sheet with back', async ({ page }) => {
    await page.goto('/?inc=85000')
    await handle(page).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByRole('button', { name: 'Open Colorado' }).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek')
    await expect(page.getByRole('navigation', { name: 'Map location' })).toContainText('Colorado', { timeout: 20000 })
    await handle(page).click()
    await page.getByLabel('Sort by').selectOption({ label: 'ZIP code' })
    const row = page.locator('[data-zip-row]').first()
    const zip = (await row.getAttribute('data-zip-row'))!
    await row.click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(page.getByTestId('zip-detail')).toContainText(zip)
    await page.getByRole('button', { name: /Back to Areas/ }).click()
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    await expect(page.locator(`[data-zip-row="${zip}"]`)).toBeFocused()
  })

  test('the Options tab holds the About links and the legend is a corner icon', async ({ page }) => {
    await page.goto('/?inc=85000&view=state&state=CO')
    await expect(page.getByRole('region', { name: 'Map legend' }).getByRole('button', { name: 'Legend' })).toBeVisible({ timeout: 20000 })
    await handle(page).click()
    await page.getByRole('tab', { name: 'Options' }).click()
    await expect(page.getByRole('navigation', { name: 'About' }).getByRole('link', { name: 'Methodology' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'About' }).getByRole('link', { name: 'Guide', exact: true })).toBeVisible()
  })
})

test.describe('Accessibility basics', () => {
  test('the viewport allows pinch zoom', async ({ page }) => {
    await page.goto('/')
    const content = await page.locator('meta[name=viewport]').getAttribute('content')
    expect(content).not.toMatch(/user-scalable|maximum-scale/)
  })

  test('info tips open on keyboard focus and close on Escape without closing the drawer', async ({ page }) => {
    await page.setViewportSize(WIDE)
    await page.goto('/?inc=85000')
    const tip = page.getByRole('button', { name: 'About your monthly gross income' })
    await tip.focus()
    await page.keyboard.press('Tab')
    await tip.focus()
    await expect(page.getByRole('tooltip').filter({ hasText: 'Monthly gross' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tooltip').filter({ hasText: 'Monthly gross' })).toBeHidden()
  })
})
