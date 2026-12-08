# Take-home pay estimator

`estimateTakeHome({ grossIncome, filingStatus, state, preTaxDeductions? })` turns gross annual income into estimated annual and monthly take-home pay for tax year 2026.
It is pure TypeScript with no dependencies, so the UI can call it directly.

## What is modeled

- Federal income tax with the 2026 brackets and standard deductions from Rev. Proc. 2025-32 (including the 2025 law changes).
- Social Security (6.2% up to the $184,500 wage base), Medicare (1.45%), and the 0.9% additional Medicare tax over $200,000 (single, head of household) or $250,000 (married filing jointly).
- State income tax for all 50 states and DC, driven by one typed table in `stateData.ts`.
- California SDI at the 2026 rate of 1.3% of all wages, with no wage cap (`CA_SDI_RATE` in `stateTax.ts`).
- `preTaxDeductions` are treated as retirement-style contributions: they lower federal and state taxable wages, do not reduce FICA wages, and are subtracted from take-home pay.
- All amounts are rounded to cents. `effectiveRate` is a fraction of gross income.

## State data

Each entry in `STATE_TAX_RULES` has a `source` (the state revenue agency) and a `taxYear`.
Figures were cross-checked against the Tax Foundation 2026 state tax table.
California and Massachusetts use 2025 figures (`taxYear: 2025`) because their 2026 indexed amounts were not available in that table.
Head of household uses each state's single schedule, except Maryland and DC, which set their own head of household deduction, and Maryland, which also files head of household on the joint rate schedule.

## Known limitations

- Local income taxes are modeled for Maryland counties and Baltimore City, New York City, Detroit and Philadelphia, chosen from the home ZIP (`localTaxId`, see `localTax.ts`); other cities are flagged, not subtracted. The take-home result carries the line as `local` and `localTax`.
- Credits are ignored, including personal exemption credits (California, Oregon, Delaware and others), the Utah taxpayer credit, the federal child tax credit, and the earned income credit.
- Itemized deductions are ignored, and so are the new 2026 federal deductions for tips, overtime, seniors and car loan interest.
- Dependents are not modeled.
- Income-based phase-outs of state deductions and exemptions are ignored except for Connecticut's and Maryland's exemptions, so Wisconsin's standard deduction applies in full at every income.
- Tax benefit recapture in Connecticut and New York is ignored.
- Oregon's federal tax subtraction, Pennsylvania's treatment of retirement deferrals, and the other state disability or family leave payroll taxes (New York SDI and PFL, Washington PFML, and similar) are not modeled; they are far smaller than California's.
- Washington's capital gains tax does not apply to wages, so Washington is treated as having no income tax.
- Income is assumed to be W-2 wages for one earner or a couple filing jointly with no other income.
