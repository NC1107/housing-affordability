import { useMortgageRate } from '../../hooks/useMortgageRate'
import { formatRateDate, marketRateFor } from '../../services/mortgageRate'
import { NumberField } from './fields'

interface MortgageRateFieldProps {
  rate: number
  termYears: 15 | 30
  onChange: (rate: number) => void
}

/** The rate stays editable; the hint says where the starting figure comes from and offers a way back to it. */
export default function MortgageRateField({ rate, termYears, onChange }: MortgageRateFieldProps) {
  const survey = useMortgageRate()
  const market = marketRateFor(survey, termYears)
  const source = `Freddie Mac ${termYears}-year average, ${formatRateDate(survey.asOf)}.`

  return (
    <div data-testid="mortgage-rate-field">
      <NumberField
        label="Mortgage interest rate"
        value={rate}
        onCommit={onChange}
        min={0}
        max={15}
        step={0.01}
        fallback={rate}
        suffix="%"
        hint={
          <>
            {source}
            {rate !== market && (
              <>
                {' '}
                <button type="button" onClick={() => onChange(market)} className="touch-target rounded font-medium text-blue-700 hover:text-blue-900">
                  Use {market}%
                </button>
              </>
            )}
          </>
        }
      />
    </div>
  )
}
