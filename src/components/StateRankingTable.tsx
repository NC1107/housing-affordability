import type { StateAffordability, Tenure } from '../types'
import { formatCurrency } from '../utils/format'

interface StateRankingTableProps {
  states: StateAffordability[]
  tenure: Tenure
  onStateClick: (stateCode: string) => void
  heightClass?: string
}

export default function StateRankingTable({ states, tenure, onStateClick, heightClass = 'max-h-72' }: StateRankingTableProps) {
  if (!states.length) return null
  const isRent = tenure === 'rent'

  return (
    <div className={`overflow-auto ${heightClass} rounded-lg border border-gray-200`}>
      <table className="w-full text-sm" aria-label="States ranked by share of ZIPs within budget">
        <thead className="sticky top-0 bg-gray-50 shadow-[0_1px_0_#e5e7eb]">
          <tr>
            <th scope="col" className="px-2 py-2 text-left font-medium text-gray-600">State</th>
            <th scope="col" className="px-2 py-2 text-right font-medium text-gray-600" title="Share of ZIPs that are comfortable or a stretch">
              Fit
            </th>
            <th scope="col" className="px-2 py-2 text-right font-medium text-gray-600" title={isRent ? 'Median monthly rent' : 'Median home value'}>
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
                  className="block w-full px-2 py-1.5 text-left text-gray-800 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
                >
                  {s.stateName}
                </button>
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums text-gray-700">{s.pctAffordable}%</td>
              <td className="px-2 py-1.5 text-right tabular-nums text-gray-700">
                {formatCurrency(isRent ? s.medianRent : s.medianHomeValue, '-')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
