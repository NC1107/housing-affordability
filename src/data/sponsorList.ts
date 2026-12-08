import sponsorsJson from './sponsors.json'
import type { Sponsor } from '../services/sponsors'
import { TEST_SPONSOR } from './testSponsor'

// The flag exists so e2e can show a labeled card. Vite replaces it at build time, so production never bundles the fixture.
export const SPONSORS: readonly Sponsor[] =
  import.meta.env.PUBLIC_AFFORDZIP_FIXTURE_SPONSOR === '1' ? [TEST_SPONSOR] : (sponsorsJson as Sponsor[])
