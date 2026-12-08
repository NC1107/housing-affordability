import fs from 'node:fs'
import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

async function openFullView(page: Page, url: string) {
  await page.goto(url)
  if (page.viewportSize()!.width < 768) await page.getByRole('button', { name: 'Open filters' }).click()
  await page.getByRole('button', { name: 'Expand View' }).click({ timeout: 30000 })
  const dialog = page.getByRole('dialog')
  const table = dialog.getByRole('table', { name: /full view/ })
  await expect(table.locator('tbody tr').first()).toBeVisible()
  return { dialog, table, rows: table.locator('tbody tr') }
}

const dollars = (text: string) => Number(text.replace(/[^0-9.]/g, ''))

test.describe('Full table view', () => {
  test('shows more than the sidebar columns, with payment and ratios', async ({ page }) => {
    const { table, rows } = await openFullView(page, '/?inc=150000&view=state&state=CO')
    const headers = await table.locator('thead th').allInnerTexts()
    for (const label of ['ZIP', 'City', 'Tier', 'Home value', 'Est. payment', 'Price / income', 'Rent', 'Rent / take-home', 'Household income']) {
      expect(headers.some((h) => h.startsWith(label)), label).toBe(true)
    }
    expect(await rows.count()).toBe(100)
    const first = rows.first()
    await expect(first).toContainText(/\$[\d,]+\/mo/)
    await expect(first).toContainText(/\d\.\dx/)
    await expect(first).toContainText(/Affordable|Stretch|Over budget|No data/)
  })

  test('sorts by a column and flips direction', async ({ page }) => {
    const { table, rows } = await openFullView(page, '/?inc=150000&view=state&state=CO')
    const valueColumn = 4
    const values = async () => (await rows.locator(`td:nth-child(${valueColumn + 1})`).allInnerTexts()).map(dollars).filter(Boolean)

    const header = table.getByRole('columnheader', { name: /Home value/ })
    await expect(header).toHaveAttribute('aria-sort', 'ascending')
    const ascending = await values()
    expect(ascending).toEqual([...ascending].sort((a, b) => a - b))

    await header.getByRole('button').click()
    await expect(header).toHaveAttribute('aria-sort', 'descending')
    const descending = await values()
    expect(descending).toEqual([...descending].sort((a, b) => b - a))
    expect(descending[0]).toBeGreaterThan(ascending[0])
  })

  test('filters by city or ZIP text and by tier, and reports the match count', async ({ page }) => {
    const { dialog, rows } = await openFullView(page, '/?inc=150000&view=state&state=CO')
    const count = dialog.getByTestId('full-table-count')
    const total = (await count.innerText()).match(/^([\d,]+) ZIPs$/)![1]

    await dialog.getByRole('searchbox', { name: 'Filter by ZIP or city' }).fill('denver')
    await expect(count).toContainText(`of ${total} ZIPs`)
    const cities = await rows.locator('td:nth-child(2)').allInnerTexts()
    expect(cities.length).toBeGreaterThan(0)
    expect(cities.every((c) => /denver/i.test(c))).toBe(true)

    await dialog.getByRole('searchbox', { name: 'Filter by ZIP or city' }).fill('8020')
    const zips = await rows.locator('td:nth-child(1)').allInnerTexts()
    expect(zips.every((z) => z.startsWith('8020'))).toBe(true)

    await dialog.getByRole('searchbox', { name: 'Filter by ZIP or city' }).fill('')
    await dialog.getByRole('combobox', { name: 'Filter by tier' }).selectOption('unaffordable')
    const tiers = await rows.locator('td:nth-child(4)').allInnerTexts()
    expect(tiers.length).toBeGreaterThan(0)
    expect(tiers.every((t) => t.includes('Over budget'))).toBe(true)

    await dialog.getByRole('searchbox', { name: 'Filter by ZIP or city' }).fill('zzzzzz')
    await expect(dialog.getByText('Nothing matches these filters.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'CSV' })).toBeDisabled()
  })

  test('downloads the filtered rows as CSV without any user inputs', async ({ page }) => {
    const { dialog } = await openFullView(page, '/?inc=150000&view=state&state=CO')
    await dialog.getByRole('searchbox', { name: 'Filter by ZIP or city' }).fill('denver')
    const shown = Number((await dialog.getByTestId('full-table-count').innerText()).match(/^([\d,]+) of/)![1].replace(/,/g, ''))

    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'CSV' }).click()])
    expect(download.suggestedFilename()).toBe('affordzip-zips.csv')
    const lines = fs.readFileSync((await download.path())!, 'utf8').trimEnd().split('\r\n')
    expect(lines[0]).toBe('ZIP,City,State,Tier,Home value,Est. monthly payment,Price / income,Rent,Rent % of take-home,Household income,5-year value change %')
    expect(lines).toHaveLength(shown + 1)
    expect(lines.slice(1).every((l) => /denver/i.test(l))).toBe(true)
    expect(lines.join('\n')).not.toContain('150000')
  })

  test('adds a drive-time column when a work ZIP is set', async ({ page }) => {
    const { table } = await openFullView(page, '/?inc=150000&work=80202')
    await expect(table.getByRole('columnheader', { name: /Drive/ })).toBeVisible()
  })

  test('opens the clicked ZIP on the map and closes', async ({ page }) => {
    const { rows } = await openFullView(page, '/?inc=150000&view=state&state=CO')
    const dialog = page.locator('[aria-modal=true]')
    const zip = (await rows.first().locator('td').first().innerText()).trim().slice(0, 5)
    await rows.first().click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: zip })).toBeVisible()
  })

  test('works on a phone with the ZIP column pinned while scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const { dialog, table } = await openFullView(page, '/?inc=150000&view=state&state=CO')
    const scroller = table.locator('xpath=..')
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    const zipCell = table.locator('tbody tr').first().locator('td').first()
    const before = await zipCell.boundingBox()
    await scroller.evaluate((el) => { el.scrollLeft = 400 })
    const after = await zipCell.boundingBox()
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(2)
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })

  test('the national view lists states with counts', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Expand View' }).click({ timeout: 30000 })
    const table = page.getByRole('dialog').getByRole('table', { name: /States ranked.*full view/ })
    await expect(table.locator('tbody tr').first()).toBeVisible()
    const headers = await table.locator('thead th').allInnerTexts()
    expect(headers.map((h) => h.replace(/[↑↓]/g, '').trim())).toEqual(['State', 'Fit', 'Affordable', 'Stretch', 'Over budget', 'ZIPs', 'Home value', 'Rent'])
  })
})
