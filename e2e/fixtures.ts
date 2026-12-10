import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base, expect } from 'playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const COMMUTE_FIXTURES = path.join(here, 'fixtures', 'commute')

const OPENFREEMAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'

// Keeps e2e hermetic: tiles are answered with empty vector tiles, and the source keeps the real attribution.
const BASEMAP_STYLE = {
  version: 8,
  sources: {
    openmaptiles: {
      type: 'vector',
      tiles: ['https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf'],
      attribution: OPENFREEMAP_ATTRIBUTION,
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#f2f3f0' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#c8d8e8' } },
  ],
}

/**
 * The real commute shards are generated elsewhere and gitignored, so serve the committed fixture
 * for the Denver 802 prefix and 404 everything else, as production does for a missing shard.
 */
const ALLOWED_EXTERNAL_HOSTS = new Set(['tiles.openfreemap.org'])

function isUnexpectedExternal(url: URL): boolean {
  const isWeb = url.protocol === 'http:' || url.protocol === 'https:'
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  return isWeb && !isLocal && !ALLOWED_EXTERNAL_HOSTS.has(url.hostname)
}

const BUNDLED_RATE = path.join(here, '..', 'src', 'data', 'mortgageRate.json')

export const test = base.extend<{ onboardingSeen: boolean; startChoice: 'own' | 'none' }>({
  // Most specs are about the tool, so they start as a returning visitor; the onboarding spec turns this off.
  onboardingSeen: [true, { option: true }],
  // The guided setup opens on a choice between your own numbers and the average household; specs that walk the steps want their own numbers.
  startChoice: ['own', { option: true }],
  page: async ({ page, onboardingSeen, startChoice }, use) => {
    if (startChoice === 'own') {
      await page.addLocatorHandler(page.getByRole('button', { name: /^Use your own numbers/ }), (own) => own.click())
    }
    // The preview server cannot run Pages Functions, so the live rate is answered with the figure the page already bundles.
    await page.route('**/api/mortgage-rate', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(BUNDLED_RATE) }))
    if (onboardingSeen) await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
    const blockedHosts: string[] = []
    await page.route(isUnexpectedExternal, (route) => {
      blockedHosts.push(new URL(route.request().url()).hostname)
      return route.abort('blockedbyclient')
    })
    await page.route('**/data/commute/**', (route) => {
      const file = path.basename(new URL(route.request().url()).pathname)
      const fixture = path.join(COMMUTE_FIXTURES, file)
      if (fs.existsSync(fixture)) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(fixture) })
      }
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })
    })
    await page.route('https://tiles.openfreemap.org/**', (route) => {
      if (route.request().url().includes('/styles/')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BASEMAP_STYLE) })
      }
      return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: Buffer.alloc(0) })
    })
    await use(page)
    expect(blockedHosts, 'requests to hosts the site should not call').toEqual([])
  },
})

export { expect }
