import { defineConfig } from 'playwright/test'

const port = Number(process.env.E2E_PORT ?? 4173)
const affordPort = Number(process.env.E2E_AFFORD_PORT ?? port + 100)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 4,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
  // Astro's preview server cannot run Pages Functions, so a second server serves the same build plus /afford.
  webServer: [
    {
      command: `PUBLIC_AFFORDZIP_FIXTURE_SPONSOR=1 npx astro build --outDir dist-e2e && npx astro preview --outDir dist-e2e --port ${port} --ignore-lock`,
      port,
      reuseExistingServer: !!process.env.E2E_REUSE_SERVER,
      timeout: 240000,
    },
    {
      command: `npx tsx scripts/afford-preview.ts dist-e2e ${affordPort}`,
      port: affordPort,
      reuseExistingServer: !!process.env.E2E_REUSE_SERVER,
      timeout: 60000,
    },
  ],
})
