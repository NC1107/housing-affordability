import { breakEvenLine, breakEvenMissingReason, type BreakEven } from '../services/breakEven'
import InfoTip from './InfoTip'

function Assumptions({ result }: { result: BreakEven }) {
  if (result.kind !== 'months' && result.kind !== 'not-within-horizon') return <>{breakEvenMissingReason(result.kind)}</>
  const { used } = result
  const appreciation = used.appreciationIsDefault ? `${used.defaultAppreciationPct}% (no local figure)` : `${used.appreciationPct.toFixed(1)}% from the 5-year trend`
  return (
    <>
      <span className="block font-semibold">Assumptions</span>
      <span className="block">Home value +{appreciation} a year, rent +{used.rentGrowthPct}%, upkeep {used.maintenancePct}% of value, selling costs {used.sellingCostPct}%, {used.opportunityRatePct}% return on the cash.</span>
      <span className="block">An estimate, not advice.</span>
      <a href="/methodology#break-even" target="_blank" rel="noopener" className="mt-1 inline-block rounded text-blue-700 underline underline-offset-2 hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-blue-600">
        How it works<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </>
  )
}

/** One quiet line saying when buying overtakes renting, with the assumptions one tap away. */
export default function BreakEvenLine({ result, floor = false, testId = 'break-even' }: { result: BreakEven; floor?: boolean; testId?: string }) {
  const estimated = result.kind === 'months' || result.kind === 'not-within-horizon'
  return (
    <div data-testid={testId} className="flex items-center gap-1">
      <span>
        {breakEvenLine(result)}
        {floor && estimated ? ' (price is a floor)' : ''}
      </span>
      <InfoTip label="About the break-even estimate">
        <Assumptions result={result} />
      </InfoTip>
    </div>
  )
}
