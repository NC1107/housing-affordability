import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { openTakeHomeBreakdown } from './helpers'

const DC_WORK_ZIP = { zip: '20024', lon: -77.0268, lat: 38.8705 }
const map = (page: Page) => page.getByTestId('map')

function project(center: string, zoom: number, box: { x: number; y: number; width: number; height: number }, lon: number, lat: number) {
  const [centerLon, centerLat] = center.split(',').map(Number)
  const world = (lo: number, la: number) => {
    const size = 512 * 2 ** zoom
    const rad = (la * Math.PI) / 180
    return [((lo + 180) / 360) * size, ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * size]
  }
  const [cx, cy] = world(centerLon, centerLat)
  const [x, y] = world(lon, lat)
  return { x: box.x + box.width / 2 + x - cx, y: box.y + box.height / 2 + y - cy }
}

async function pointOf(page: Page, lon: number, lat: number) {
  const box = (await map(page).boundingBox())!
  const center = (await map(page).getAttribute('data-center'))!
  const zoom = Number(await map(page).getAttribute('data-zoom'))
  return project(center, zoom, box, lon, lat)
}

// Neighboring dots sit a few pixels apart at the state's zoom, so zoom in until a click can only hit one.
async function zoomInOn(page: Page, lon: number, lat: number, minZoom: number) {
  for (let attempt = 0; attempt < 12; attempt++) {
    if (Number(await map(page).getAttribute('data-zoom')) >= minZoom) return
    const { x, y } = await pointOf(page, lon, lat)
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, -400)
    await page.waitForTimeout(400)
  }
}

async function openMarylandView(page: Page) {
  await page.goto('/?inc=150000&view=state&state=MD')
  await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 30000 })
  await expect(map(page)).not.toHaveAttribute('data-center', '')
  await page.waitForTimeout(1500)
}

// Under load the zoom can still be settling, or the dots not yet drawn at the new zoom, when the first click lands, so recompute the point and click again until the ZIP opens.
async function clickDcWorkZip(page: Page) {
  await zoomInOn(page, DC_WORK_ZIP.lon, DC_WORK_ZIP.lat, 10)
  await expect(async () => {
    const { x, y } = await pointOf(page, DC_WORK_ZIP.lon, DC_WORK_ZIP.lat)
    await page.mouse.click(x, y)
    await expect(page.getByTestId('zip-detail')).toContainText(DC_WORK_ZIP.zip, { timeout: 1500 })
  }).toPass({ timeout: 15000 })
}

test.describe('Work ZIP in a neighboring state', () => {
  test('neighbor ZIPs are drawn as dots beside an open state and not on the nationwide map', async ({ page }) => {
    await openMarylandView(page)
    await expect(map(page)).not.toHaveAttribute('data-field-count', '0')
    await page.getByRole('button', { name: /All states/ }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth', { timeout: 20000 })
    await expect(map(page)).toHaveAttribute('data-field-count', '0')
  })

  test('a Maryland resident can pick a DC ZIP on the map as the work ZIP', async ({ page }) => {
    await openMarylandView(page)
    await clickDcWorkZip(page)
    await page.getByTestId('zip-detail').getByRole('button', { name: 'Use as my work location' }).click()

    await expect(page.getByTestId('commute-count')).toContainText('7 ZIPs with data within a 45 minute rush hour drive', { timeout: 20000 })
    await expect(page.getByLabel(/^Work location/)).toHaveValue(DC_WORK_ZIP.zip)
    await expect(map(page)).toHaveAttribute('data-reach-count', '7')
    await expect(page.getByLabel('State of residence')).toContainText('Auto (MD')
  })

  test('the commute zone spans DC, Maryland and Virginia', async ({ page }) => {
    await openMarylandView(page)
    await page.getByLabel(/^Work location/).fill(DC_WORK_ZIP.zip)
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('heading', { name: 'Commute zone', level: 2 })).toBeVisible()
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    for (const zip of ['20001', '22201', '20910']) {
      await expect(page.locator(`[data-zip-row="${zip}"]`)).toBeVisible()
    }
  })

  test('with State on Auto, the work ZIP supplies the state tax and says so', async ({ page }) => {
    await page.goto('/?inc=150000')
    await page.getByLabel(/^Work location/).fill(DC_WORK_ZIP.zip)
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByLabel('State of residence')).toHaveValue('')
    await expect(page.getByLabel('State of residence')).toContainText('Auto (DC)')
    await expect(page.getByTestId('auto-state-source')).toHaveText('State tax uses DC from your work ZIP.')
    await openTakeHomeBreakdown(page)
    await expect(page.getByTestId('take-home')).not.toContainText('not included')

    await page.getByLabel('State of residence').selectOption('MD')
    await expect(page.getByTestId('take-home')).not.toContainText('not included')
    await expect(page.getByLabel(/^Work location/)).toHaveValue(DC_WORK_ZIP.zip)
  })

  test('the use as work location link is quiet and disappears for the work ZIP itself', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=DC&zip=20001')
    const dialog = page.getByTestId('zip-detail')
    await expect(dialog).toContainText('20001', { timeout: 20000 })
    await expect(dialog.getByRole('button', { name: 'Set as work ZIP' })).toHaveCount(0)
    await page.getByLabel(/^Work location/).fill(DC_WORK_ZIP.zip)
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })

    await expect(dialog).toHaveCount(0)
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await page.locator('[data-zip-row="20001"]').click()
    await expect(dialog).toContainText('20001')
    await expect(dialog.getByRole('button', { name: 'Use as my work location' })).toBeVisible()

    await page.getByRole('button', { name: /^Back to/ }).click()
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await page.locator(`[data-zip-row="${DC_WORK_ZIP.zip}"]`).click()
    await expect(dialog).toContainText(DC_WORK_ZIP.zip)
    await expect(dialog.getByRole('button', { name: 'Use as my work location' })).toHaveCount(0)
  })
})
