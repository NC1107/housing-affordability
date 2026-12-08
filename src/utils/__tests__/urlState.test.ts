import { describe, it, expect } from 'vitest'
import { DEBT_STEP, INCOME_STEP, applyShareState, buildShareUrl, decodeShareState, encodeShareState, type ShareState } from '../urlState'
import type { AffordabilityInputs } from '../../types'

const defaults: AffordabilityInputs = {
  annualIncome: 47000,
  filingStatus: 'single',
  residenceState: null,
  tenure: 'buy',
  comfortPct: 30,
  downPaymentPct: 20,
  interestRate: 6.5,
  loanTermYears: 30,
  propertyTaxRate: 1.1,
  annualInsurance: 1500,
  monthlyDebts: 0,
  hoaMonthly: 0,
  frontDtiPct: 28,
  backDtiPct: 36,
  monthlySpending: 0,
  includeSpending: false,
  manualMaxPrice: null,
  useManualMaxPrice: false,
}

const base: ShareState = {
  income: 83_210,
  filingState: 'NC',
  filingStatus: 'married_joint',
  tenure: 'rent',
  comfortPct: 25,
  downPaymentPct: 10,
  interestRate: 6.25,
  loanTermYears: 15,
  monthlyDebts: 487,
  workZip: '80202',
  commuteMinutes: 45,
  view: 'zip',
  state: 'NC',
  zip: '27601',
}

describe('share URL state', () => {
  it('rounds income to the nearest 5k and debts to 50 when encoding', () => {
    const params = new URLSearchParams(encodeShareState(base))
    expect(params.get('inc')).toBe('85000')
    expect(params.get('debt')).toBe('500')
  })

  it('never contains the exact income', () => {
    expect(encodeShareState(base)).not.toContain('83210')
  })

  it('round-trips every field after rounding', () => {
    const decoded = decodeShareState(encodeShareState(base), defaults)
    expect(decoded).toEqual({ ...base, income: 85000, monthlyDebts: 500 })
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

  it('sanitizes the work ZIP and snaps drive minutes to the slider', () => {
    const decoded = decodeShareState('work=8020&mins=47', defaults)
    expect(decoded.workZip).toBeNull()
    expect(decoded.commuteMinutes).toBe(45)
    expect(decodeShareState('mins=500', defaults).commuteMinutes).toBe(60)
    expect(decodeShareState('', defaults).commuteMinutes).toBe(30)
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
      ['cp', 'debt', 'dp', 'fil', 'fst', 'inc', 'mins', 'rate', 'state', 'ten', 'term', 'view', 'work', 'zip'],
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
    expect(decoded.downPaymentPct).toBe(20)
    expect(decoded.loanTermYears).toBe(30)
    expect(decoded.view).toBeNull()
    expect(decoded.zip).toBeNull()
    expect(decoded.state).toBeNull()
    expect(decoded.filingState).toBeNull()
  })

  it('clamps out-of-range values and rounds hand-edited ones', () => {
    const decoded = decodeShareState('inc=99999999&dp=1&rate=99&debt=123456&term=15', defaults)
    expect(decoded.income).toBe(2_000_000)
    expect(decoded.downPaymentPct).toBe(3)
    expect(decoded.interestRate).toBe(20)
    expect(decoded.monthlyDebts).toBe(50_000)
    expect(decoded.loanTermYears).toBe(15)
    expect(decodeShareState('inc=51234', defaults).income).toBe(50000)
  })

  it('applies shared values onto existing inputs without touching advanced fields', () => {
    const shared = decodeShareState(encodeShareState(base), defaults)
    const applied = applyShareState(defaults, shared)
    expect(applied.annualIncome).toBe(85000)
    expect(applied.interestRate).toBe(6.25)
    expect(applied.propertyTaxRate).toBe(1.1)
  })

  it('keeps the default income when the URL has none', () => {
    const applied = applyShareState(defaults, decodeShareState('', defaults))
    expect(applied.annualIncome).toBe(47000)
  })

  it('builds an absolute URL', () => {
    const url = buildShareUrl('https://affordzip.com', '/', base)
    expect(url.startsWith('https://affordzip.com/?inc=85000')).toBe(true)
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
      for (const value of [decoded.comfortPct, decoded.downPaymentPct, decoded.interestRate, decoded.monthlyDebts, decoded.commuteMinutes]) {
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
      expect(decode('dp=-10').downPaymentPct).toBe(3)
      expect(decode('cp=1000').comfortPct).toBe(50)
    })

    it('keeps tiny positive incomes at the minimum step', () => {
      expect(decode('inc=1').income).toBe(5000)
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
    it('rounds income midpoints up to the next 5k step', () => {
      expect(decodeShareState('inc=47499', defaults).income).toBe(45000)
      expect(decodeShareState('inc=47500', defaults).income).toBe(50000)
      expect(decodeShareState('inc=2500', defaults).income).toBe(5000)
      expect(decodeShareState('inc=2499', defaults).income).toBe(5000)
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

    it('encodes income as a multiple of 5000 and debts as a multiple of 50 for any input', () => {
      const random = lcg(42)
      const specials = [0, -1, 1, 4999, 5000, 2500, 2_000_000, 2_000_001, 1e12, Number.MAX_SAFE_INTEGER]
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

    it('decodes any numeric income to a multiple of 5000 and never an exact value', () => {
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
