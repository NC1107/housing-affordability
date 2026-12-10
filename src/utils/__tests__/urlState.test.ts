import { describe, it, expect } from 'vitest'
import { DEBT_STEP, INCOME_STEP, applyShareState, buildShareUrl, decodeShareState, describeShareContents, encodeShareState, type ShareState } from '../urlState'
import type { AffordabilityInputs } from '../../types'

const defaults: AffordabilityInputs = {
  annualIncome: 47000,
  filingStatus: 'single',
  residenceState: null,
  residenceLocalTax: null,
  tenure: 'buy',
  comfortPct: 30,
  cashForDownPayment: null,
  assumedDownPct: 20,
  closingCostPct: 3,
  interestRate: 6.5,
  loanTermYears: 30,
  propertyTaxRate: null,
  annualInsurance: null,
  monthlyDebts: 0,
  hoaMonthly: 0,
  frontDtiPct: null,
  backDtiPct: 43,
  currentRent: null,
  monthlySpending: 0,
  includeSpending: false,
  manualMaxPrice: null,
}

const base: ShareState = {
  income: 83_210,
  filingState: 'NC',
  filingStatus: 'married_joint',
  tenure: 'rent',
  comfortPct: 25,
  cash: 61_400,
  assumedDownPct: 10,
  closingCostPct: 3,
  interestRate: 6.25,
  loanTermYears: 15,
  monthlyDebts: 487,
  currentRent: 2_380,
  frontDtiPct: 28,
  backDtiPct: 36,
  currentZip: '27603',
  workZip: '80202',
  commuteMinutes: 45,
  rushHour: true,
  propertyTaxRate: null,
  annualInsurance: null,
  hoaMonthly: 0,
  manualMaxPrice: null,
  monthlySpending: 0,
  includeSpending: false,
  view: 'zip',
  state: 'NC',
  zip: '27601',
}

describe('share URL state', () => {
  it('rounds income and cash to $1,000, rent to $50 and debts to $50 when encoding', () => {
    const params = new URLSearchParams(encodeShareState(base))
    expect(params.get('inc')).toBe('83000')
    expect(params.get('cash')).toBe('61000')
    expect(params.get('rent')).toBe('2400')
    expect(params.get('debt')).toBe('500')
  })

  it('keeps a $142,000 income and $60,000 of cash exactly through a share link', () => {
    const typed = { ...base, income: 142_000, cash: 60_000, currentRent: 2_400 }
    const decoded = decodeShareState(encodeShareState(typed), defaults)
    expect([decoded.income, decoded.cash, decoded.currentRent]).toEqual([142_000, 60_000, 2_400])
  })

  it('carries the commute filter and the current ZIP', () => {
    const params = new URLSearchParams(encodeShareState({ ...base, workZip: '80202', commuteMinutes: 35 }))
    expect([params.get('work'), params.get('mins'), params.get('cur')]).toEqual(['80202', '35', '27603'])
  })

  it('ignores a filing state the tax rules do not cover instead of crashing later', () => {
    expect(decodeShareState('fst=PR', defaults).filingState).toBeNull()
    expect(decodeShareState('fst=ZZ&inc=90000', defaults).filingState).toBeNull()
    expect(decodeShareState('fst=pr', defaults).filingState).toBeNull()
    expect(decodeShareState('fst=tx', defaults).filingState).toBe('TX')
  })

  it('still opens Puerto Rico as a map view', () => {
    expect(decodeShareState('view=state&state=PR', defaults).state).toBe('PR')
  })

  it('never encodes a state the tax rules do not cover as the filing state', () => {
    expect(new URLSearchParams(encodeShareState({ ...base, filingState: 'PR' })).has('fst')).toBe(false)
  })

  it('describes exactly what a link contains', () => {
    const text = describeShareContents({ ...base, workZip: '80202' })
    expect(text).toContain('income $83,000 (rounded to $1,000)')
    expect(text).toContain('cash $61,000 (rounded to $1,000)')
    expect(text).toContain('current rent $2,400 (rounded to $50)')
    expect(text).toContain('debts $500 a month (rounded to $50)')
    expect(text).toContain('current ZIP 27603')
    expect(text).toContain('work ZIP 80202 with a 45 minute drive filter')
    expect(text).not.toContain('83,210')
  })

  it('names the open ZIP only when the link opens one', () => {
    expect(describeShareContents({ ...base, view: 'zip', state: 'DC', zip: '20006' })).toContain('the open ZIP 20006')
    expect(describeShareContents({ ...base, view: 'state', state: 'DC', zip: null })).not.toContain('open ZIP')
  })

  it('only says a figure was rounded when rounding changed it', () => {
    const exact = describeShareContents({ ...base, income: 78_000, cash: 25_000, currentRent: 1_400, monthlyDebts: 350 })
    expect(exact).toContain('income $78,000,')
    expect(exact).toContain('cash $25,000,')
    expect(exact).not.toContain('rounded to $1,000')
    expect(exact).toContain('debts $350 a month')
    expect(describeShareContents({ ...base, income: 78_400 })).toContain('income $78,000 (rounded to $1,000)')
  })

  it('carries the ZIPs being compared, capped and validated, and mentions them in the confirmation', () => {
    const state: ShareState = { ...base, compare: ['20006', '20745', 'abcde', '20006', '30301', '30302', '30303', '30304'] }
    const decoded = decodeShareState(encodeShareState(state), defaults)
    expect(decoded.compare).toEqual(['20006', '20745', '30301', '30302'])
    expect(describeShareContents(state)).toContain('4 ZIPs to compare')
    expect(new URLSearchParams(encodeShareState(base)).has('cmp')).toBe(false)
    expect(decodeShareState(encodeShareState(base), defaults).compare).toBeUndefined()
  })

  it('never contains the exact income', () => {
    expect(encodeShareState(base)).not.toContain('83210')
  })

  it('round-trips every field after rounding', () => {
    const decoded = decodeShareState(encodeShareState(base), defaults)
    expect(decoded).toEqual({ ...base, income: 83000, cash: 61000, currentRent: 2400, monthlyDebts: 500 })
  })

  it('encodes the filing status with short, stable values', () => {
    const encode = (filingStatus: ShareState['filingStatus']) => new URLSearchParams(encodeShareState({ ...base, filingStatus })).get('fil')
    expect(encode('single')).toBe('single')
    expect(encode('married_joint')).toBe('married')
    expect(encode('head_of_household')).toBe('hoh')
    expect(encode(null)).toBeNull()
  })

  it('reads old links that used fil=married', () => {
    expect(decodeShareState('fil=married', defaults).filingStatus).toBe('married_joint')
    expect(decodeShareState('fil=bogus', defaults).filingStatus).toBeNull()
  })

  it('carries the work ZIP and drive minutes only when a work ZIP is set', () => {
    const params = new URLSearchParams(encodeShareState(base))
    expect(params.get('work')).toBe('80202')
    expect(params.get('mins')).toBe('45')
    const without = new URLSearchParams(encodeShareState({ ...base, workZip: null }))
    expect(without.has('work')).toBe(false)
    expect(without.has('mins')).toBe(false)
  })

  it('writes only an off-peak choice, only with a work ZIP, and says so in the confirmation', () => {
    const off = { ...base, rushHour: false }
    expect(new URLSearchParams(encodeShareState(off)).get('rush')).toBe('0')
    expect(new URLSearchParams(encodeShareState(base)).has('rush')).toBe(false)
    expect(new URLSearchParams(encodeShareState({ ...off, workZip: null })).has('rush')).toBe(false)
    expect(describeShareContents(off)).toContain('minute drive filter off-peak')
    expect(describeShareContents(base)).toContain('minute drive filter at rush hour')
  })

  it('opens links made before the off-peak choice existed on rush hour, the default for a commute', () => {
    expect(decodeShareState('work=80202', defaults).rushHour).toBe(true)
    expect(decodeShareState('work=80202&rush=1', defaults).rushHour).toBe(true)
    expect(decodeShareState('work=80202&rush=0', defaults).rushHour).toBe(false)
    expect(decodeShareState('work=80202&rush=yes', defaults).rushHour).toBe(true)
    expect(decodeShareState('inc=120000', defaults).rushHour).toBe(true)
  })

  it('sanitizes the work ZIP and snaps drive minutes to the slider', () => {
    const decoded = decodeShareState('work=8020&mins=47', defaults)
    expect(decoded.workZip).toBeNull()
    expect(decoded.commuteMinutes).toBe(45)
    expect(decodeShareState('mins=500', defaults).commuteMinutes).toBe(60)
    expect(decodeShareState('', defaults).commuteMinutes).toBe(45)
  })

  it('applies filing status, tenure and comfort percentage from the link', () => {
    const applied = applyShareState(defaults, decodeShareState(encodeShareState(base), defaults))
    expect(applied.filingStatus).toBe('married_joint')
    expect(applied.residenceState).toBe('NC')
    expect(applied.tenure).toBe('rent')
    expect(applied.comfortPct).toBe(25)
  })

  it('never puts an exact income or an address in the link', () => {
    const encoded = encodeShareState(base)
    expect(encoded).not.toContain('83210')
    expect([...new URLSearchParams(encoded).keys()].sort()).toEqual(
      ['cash', 'cc', 'cp', 'cur', 'dp', 'dti', 'debt', 'fdti', 'fil', 'fst', 'inc', 'mins', 'rate', 'rent', 'state', 'ten', 'term', 'view', 'work', 'zip'].sort(),
    )
  })

  it('omits view details when no view is selected', () => {
    const params = new URLSearchParams(encodeShareState({ ...base, view: null }))
    expect(params.has('view')).toBe(false)
    expect(params.has('state')).toBe(false)
    expect(params.has('zip')).toBe(false)
  })

  it('omits the ZIP for non-zip views', () => {
    const params = new URLSearchParams(encodeShareState({ ...base, view: 'state' }))
    expect(params.get('state')).toBe('NC')
    expect(params.has('zip')).toBe(false)
  })

  it('falls back to defaults for missing or malformed params', () => {
    const decoded = decodeShareState('inc=abc&dp=x&term=20&view=bogus&zip=1234&state=ZZ&fst=xx', defaults)
    expect(decoded.income).toBeNull()
    expect(decoded.assumedDownPct).toBe(20)
    expect(decoded.loanTermYears).toBe(30)
    expect(decoded.view).toBeNull()
    expect(decoded.zip).toBeNull()
    expect(decoded.state).toBeNull()
    expect(decoded.filingState).toBeNull()
  })

  it('clamps out-of-range values and rounds hand-edited ones', () => {
    const decoded = decodeShareState('inc=99999999&dp=80&rate=99&debt=123456&term=15', defaults)
    expect(decoded.income).toBe(2_000_000)
    expect(decoded.assumedDownPct).toBe(50)
    expect(decoded.interestRate).toBe(20)
    expect(decoded.monthlyDebts).toBe(50_000)
    expect(decoded.loanTermYears).toBe(15)
    expect(decodeShareState('inc=51234', defaults).income).toBe(51000)
  })

  it('applies shared values onto existing inputs without touching advanced fields', () => {
    const shared = decodeShareState(encodeShareState(base), defaults)
    const applied = applyShareState(defaults, shared)
    expect(applied.annualIncome).toBe(83000)
    expect(applied.interestRate).toBe(6.25)
    expect(applied.propertyTaxRate).toBeNull()
  })

  it('carries tax and insurance overrides, HOA, a manual price and spending through a link', () => {
    const typed = { ...base, propertyTaxRate: 1.85, annualInsurance: 4200, hoaMonthly: 350, manualMaxPrice: 525_000, monthlySpending: 1800, includeSpending: true }
    const applied = applyShareState(defaults, decodeShareState(encodeShareState(typed), defaults))
    expect(applied).toMatchObject({ propertyTaxRate: 1.85, annualInsurance: 4200, hoaMonthly: 350, manualMaxPrice: 525_000, monthlySpending: 1800, includeSpending: true })
    const text = describeShareContents(typed)
    for (const phrase of ['property tax and insurance', 'HOA dues', 'price limit', 'monthly spending']) expect(text).toContain(phrase)
  })

  it('omits unset overrides so links stay short', () => {
    const keys = [...new URLSearchParams(encodeShareState(base)).keys()]
    for (const key of ['ptr', 'ins', 'hoa', 'max', 'spend', 'sp']) expect(keys).not.toContain(key)
  })

  it('reads both the fragment and the older query-string form of a link', () => {
    const encoded = encodeShareState(base)
    expect(decodeShareState(`?${encoded}`, defaults)).toEqual(decodeShareState(encoded, defaults))
  })

  it('keeps the default income when the URL has none', () => {
    const applied = applyShareState(defaults, decodeShareState('', defaults))
    expect(applied.annualIncome).toBe(47000)
  })

  it('builds an absolute URL', () => {
    const url = buildShareUrl('https://affordzip.com', '/', base)
    expect(url.startsWith('https://affordzip.com/#inc=83000')).toBe(true)
    expect(url).not.toContain('?')
  })
  describe('hostile input', () => {
    const decode = (search: string) => decodeShareState(search, defaults)

    it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf'])('ignores fil=%s without crashing', (key) => {
      expect(decode(`fil=${key}`).filingStatus).toBeNull()
    })

    it.each(['__proto__', 'constructor', 'toString', 'CONSTRUCTOR', '__PROTO__'])('rejects state codes like %s', (key) => {
      const decoded = decode(`fst=${key}&state=${key}`)
      expect(decoded.filingState).toBeNull()
      expect(decoded.state).toBeNull()
    })

    it.each(['Infinity', '-Infinity', '1e309', 'NaN', 'abc', '', ' ', '0x10', '1,000'])('treats numeric junk %j as missing or finite', (raw) => {
      const decoded = decode(`inc=${raw}&dp=${raw}&rate=${raw}&debt=${raw}&cp=${raw}&mins=${raw}&term=${raw}`)
      expect(decoded.income === null || Number.isFinite(decoded.income)).toBe(true)
      for (const value of [decoded.comfortPct, decoded.assumedDownPct, decoded.interestRate, decoded.monthlyDebts, decoded.commuteMinutes]) {
        expect(Number.isFinite(value)).toBe(true)
      }
      expect([15, 30]).toContain(decoded.loanTermYears)
    })

    it('rejects non-positive income and clamps negative debts and rates', () => {
      expect(decode('inc=-5').income).toBeNull()
      expect(decode('inc=0').income).toBeNull()
      expect(decode('debt=-5').monthlyDebts).toBe(0)
      expect(Object.is(decode('debt=-5').monthlyDebts, 0)).toBe(true)
      expect(decode('rate=-3').interestRate).toBe(0.1)
      expect(decode('dp=-10').assumedDownPct).toBe(0)
      expect(decode('dp=0').assumedDownPct).toBe(0)
      expect(decode('cp=1000').comfortPct).toBe(50)
    })

    it('keeps tiny positive incomes at the minimum step', () => {
      expect(decode('inc=1').income).toBe(1000)
    })

    it('accepts only 15 and 30 year terms', () => {
      expect(decode('term=20').loanTermYears).toBe(30)
      expect(decode('term=15').loanTermYears).toBe(15)
      expect(decode('term=15.5').loanTermYears).toBe(30)
      expect(decode('term=').loanTermYears).toBe(30)
    })

    it('uses the first value of repeated params', () => {
      const decoded = decode('inc=50000&inc=90000&view=state&view=zip&state=NC&state=TX')
      expect(decoded.income).toBe(50000)
      expect(decoded.view).toBe('state')
      expect(decoded.state).toBe('NC')
    })

    it.each(['0123', '012345', '12345abc', 'abcde', '1234 ', ' 12345', '12345\n', '１２３４５', '1e4000'])('rejects ZIP %j', (zip) => {
      const decoded = decode(`zip=${encodeURIComponent(zip)}&work=${encodeURIComponent(zip)}`)
      expect(decoded.zip).toBeNull()
      expect(decoded.workZip).toBeNull()
    })

    it('keeps leading zeros in valid ZIPs', () => {
      expect(decode('zip=01234&work=00501')).toMatchObject({ zip: '01234', workZip: '00501' })
    })

    it('normalizes lowercase state codes and rejects invalid ones', () => {
      expect(decode('state=nc&fst=tx')).toMatchObject({ state: 'NC', filingState: 'TX' })
      expect(decode('state=N&fst=NCC')).toMatchObject({ state: null, filingState: null })
    })

    it('decodes every garbage string to a fully sanitized state', () => {
      const garbage = ['%', '%zz', '&&&', '=', '====', 'inc', '[]', 'inc[]=5', 'view=__proto__&ten=__proto__', '\u0000', 'a'.repeat(10_000)]
      for (const search of garbage) {
        const decoded = decode(search)
        expect(decoded.tenure === 'buy' || decoded.tenure === 'rent').toBe(true)
        expect(decoded.income).toBeNull()
      }
    })
  })

  describe('encoding never leaks beyond the whitelist', () => {
    it('ignores extra keys smuggled in through a cast', () => {
      const smuggled = { ...base, address: '1 Main St', exactIncome: 83_210, email: 'a@b.c' } as unknown as ShareState
      const keys = [...new URLSearchParams(encodeShareState(smuggled)).keys()]
      expect(keys).not.toContain('address')
      expect(keys).not.toContain('exactIncome')
      expect(encodeShareState(smuggled)).not.toContain('Main')
      expect(encodeShareState(smuggled)).not.toContain('a%40b.c')
    })

    it('drops free-text values from the ZIP and state fields', () => {
      const dirty = { ...base, filingState: '1 Main St', workZip: '12 Oak Ave', state: 'Raleigh', zip: '27601 Oak' } as ShareState
      const params = new URLSearchParams(encodeShareState(dirty))
      for (const key of ['fst', 'work', 'state', 'zip', 'mins']) expect(params.has(key)).toBe(false)
    })

    it('drops unknown enum values', () => {
      const dirty = { ...base, filingStatus: '__proto__', view: 'bogus' } as unknown as ShareState
      const params = new URLSearchParams(encodeShareState(dirty))
      expect(params.has('fil')).toBe(false)
      expect(params.has('view')).toBe(false)
    })

    it('emits finite numbers for non-finite inputs', () => {
      const params = new URLSearchParams(encodeShareState({ ...base, income: Infinity, monthlyDebts: Infinity, interestRate: 6.5 }))
      expect(params.get('inc')).toBe('2000000')
      expect(params.get('debt')).toBe('50000')
    })
  })

  describe('rounding', () => {
    it('rounds income midpoints up to the next $1,000 step', () => {
      expect(decodeShareState('inc=47499', defaults).income).toBe(47000)
      expect(decodeShareState('inc=47500', defaults).income).toBe(48000)
      expect(decodeShareState('inc=2500', defaults).income).toBe(3000)
      expect(decodeShareState('inc=499', defaults).income).toBe(1000)
    })

    it('rounds debt midpoints up to the next 50 step', () => {
      expect(decodeShareState('debt=24', defaults).monthlyDebts).toBe(0)
      expect(decodeShareState('debt=25', defaults).monthlyDebts).toBe(50)
      expect(decodeShareState('debt=74', defaults).monthlyDebts).toBe(50)
      expect(decodeShareState('debt=75', defaults).monthlyDebts).toBe(100)
    })

    it('rounds the rate to two decimals', () => {
      expect(decodeShareState('rate=6.254', defaults).interestRate).toBe(6.25)
      expect(decodeShareState('rate=6.256', defaults).interestRate).toBe(6.26)
    })
  })

  describe('privacy sweep', () => {
    function lcg(seed: number): () => number {
      let state = seed
      return () => {
        state = (state * 1664525 + 1013904223) % 4294967296
        return state / 4294967296
      }
    }

    it('encodes income as a multiple of 1000 and debts as a multiple of 50 for any input', () => {
      const random = lcg(42)
      const specials = [0, -1, 1, 999, 5000, 2500, 2_000_000, 2_000_001, 1e12, Number.MAX_SAFE_INTEGER]
      const values = [...specials, ...Array.from({ length: 2000 }, () => Math.floor(random() * 3_000_000) + random())]
      for (const value of values) {
        const params = new URLSearchParams(encodeShareState({ ...base, income: value, monthlyDebts: Math.abs(value) % 80_000 }))
        const inc = params.get('inc')
        if (inc !== null) {
          expect(Number(inc) % INCOME_STEP).toBe(0)
          expect(Number(inc)).toBeGreaterThanOrEqual(INCOME_STEP)
          expect(Number(inc)).toBeLessThanOrEqual(2_000_000)
        }
        const debt = Number(params.get('debt'))
        expect(debt % DEBT_STEP).toBe(0)
        expect(debt).toBeGreaterThanOrEqual(0)
        expect(debt).toBeLessThanOrEqual(50_000)
      }
    })

    it('decodes any numeric income to a multiple of 1000 and never an exact value', () => {
      const random = lcg(7)
      for (let i = 0; i < 2000; i++) {
        const income = Math.floor(random() * 2_500_000) + 1
        const decoded = decodeShareState(`inc=${income}&debt=${Math.floor(random() * 60_000)}`, defaults)
        expect(decoded.income! % INCOME_STEP).toBe(0)
        expect(decoded.monthlyDebts % DEBT_STEP).toBe(0)
      }
    })

    it('is idempotent: decode(encode(decode(x))) equals decode(x)', () => {
      const random = lcg(99)
      for (let i = 0; i < 500; i++) {
        const search = `inc=${Math.floor(random() * 3e6)}&debt=${Math.floor(random() * 6e4)}&rate=${(random() * 25).toFixed(3)}&dp=${Math.floor(random() * 80)}&cp=${Math.floor(random() * 80)}&mins=${Math.floor(random() * 90)}&work=80202`
        const once = decodeShareState(search, defaults)
        expect(decodeShareState(encodeShareState(once), defaults)).toEqual(once)
      }
    })
  })
})
