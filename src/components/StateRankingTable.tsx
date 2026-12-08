import type { StateAffordability, Tenure } from '../types'
import { formatCurrency } from '../utils/format'

interface StateRankingTableProps {
  states: StateAffordability[]
  tenure: Tenure
  onStateClick: (stateCode: string) => void
}

export default function StateRankingTable({ states, tenure, onStateClick }: StateRankingTableProps) {
  if (!states.length) return null
  const isRent = tenure === 'rent'

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200">
      <table className="w-full text-sm" aria-label="States ranked by share of ZIPs within budget">
        <thead className="bg-gray-50 text-xs text-gray-700">
          <tr>
            <th scope="col" className="h-10 px-3 text-left font-medium pointer-coarse:h-11">State</th>
            <th scope="col" className="h-10 px-3 text-right font-medium pointer-coarse:h-11" title="Share of ZIPs that are affordable or a stretch">Share fitting</th>
            <th scope="col" className="h-10 px-3 text-right font-medium pointer-coarse:h-11" title={isRent ? 'Median monthly rent' : 'Median home value'}>
              {isRent ? 'Rent' : 'Value'}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {states.map((s) => (
            <tr key={s.state}>
              <td className="p-0">
                <button
                  type="button"
                  onClick={() => onStateClick(s.state)}
                  aria-label={`Open ${s.stateName}`}
                  className="ctl block h-11 w-full px-3 text-left text-gray-900 hover:bg-gray-50 focus-visible:-outline-offset-2"
                >
                  {s.stateName}
                </button>
              </td>
              <td className="h-11 px-3 text-right tabular-nums text-gray-800">{s.pctAffordable}%</td>
              <td className="h-11 px-3 text-right tabular-nums text-gray-800">{formatCurrency(isRent ? s.medianRent : s.medianHomeValue, '-')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
