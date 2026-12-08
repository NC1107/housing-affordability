import { describe, it, expect } from 'vitest'
import { applyShareState, buildShareUrl, decodeShareState, encodeShareState, type ShareState } from '../urlState'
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
})
