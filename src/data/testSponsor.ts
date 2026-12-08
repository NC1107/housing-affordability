import type { Sponsor } from '../services/sponsors'

/** Fictional advertiser used only by tests. It is never listed in sponsors.json. */
export const TEST_SPONSOR: Sponsor = {
  id: 'test-sponsor',
  name: 'Test Agent',
  brokerage: 'Example Realty Test Brokerage',
  licenseNumber: 'TEST-000000',
  licenseState: 'CO',
  states: ['CO'],
  url: 'https://example.com/test-agent',
}
