import { useId } from 'react'

interface LoanTermChoiceProps {
  value: 15 | 30
  onChange: (years: 15 | 30) => void
}

export default function LoanTermChoice({ value, onChange }: LoanTermChoiceProps) {
  const termId = useId()
  return (
    <div>
      <span id={termId} className="mb-1 block text-xs font-medium text-gray-700">Loan term</span>
      <div className="flex overflow-hidden rounded-lg border border-edge" role="group" aria-labelledby={termId}>
        {([30, 15] as const).map((years, i) => (
          <button
            key={years}
            type="button"
            onClick={() => onChange(years)}
            aria-pressed={value === years}
            className={`ctl flex-1 px-3 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-edge' : ''}
              ${value === years ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-800 hover:bg-gray-50'}`}
          >
            {years} yr
          </button>
        ))}
      </div>
    </div>
  )
}
