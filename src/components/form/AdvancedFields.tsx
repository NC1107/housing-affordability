import type { AffordabilityInputs } from '../../types'
import { DTI_PRESETS, dtiPresetOf } from '../../services/defaults'
import type { LocalCosts } from '../../services/localCosts'
import { formatCurrency } from '../../utils/format'
import { MoneyField, NumberField, OptionalNumberField } from './fields'

interface AdvancedFieldsProps {
  inputs: AffordabilityInputs
  /** Tax and insurance for the area in view, shown as what is used while the fields are empty. */
  local: LocalCosts
  onChange: (patch: Partial<AffordabilityInputs>) => void
}

export default function AdvancedFields({ inputs, local, onChange }: AdvancedFieldsProps) {
  const isRent = inputs.tenure === 'rent'

  return (
    <div id="advanced-settings" className="space-y-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3">
      {!isRent && (
        <>
          <OptionalNumberField
            label="Property tax rate"
            value={inputs.propertyTaxRate}
            onCommit={(propertyTaxRate) => onChange({ propertyTaxRate })}
            min={0} max={5} suffix="%" placeholder={`Local: ${local.propertyTaxRate.toFixed(2)}`}
            hint="Leave empty to use each ZIP's county effective rate."
          />
          <MoneyField
            label="Annual home insurance"
            value={inputs.annualInsurance}
            onCommit={(annualInsurance) => onChange({ annualInsurance })}
            placeholder={`State average: ${formatCurrency(local.annualInsurance)}`}
            hint="Leave empty to use the state average premium."
            compact
          />
          <NumberField
            label="Closing costs"
            value={inputs.closingCostPct}
            onCommit={(closingCostPct) => onChange({ closingCostPct })}
            min={0} max={10} step={0.5} fallback={3} suffix="%" compact
            hint="Share of the price paid at closing, on top of the down payment. Default 3%."
          />
          <NumberField
            label="Monthly HOA dues"
            value={inputs.hoaMonthly}
            onCommit={(hoaMonthly) => onChange({ hoaMonthly })}
            min={0} max={5000} step={25} fallback={0} prefix="$" compact
          />
        </>
      )}

      <NumberField
        label="Monthly debts (car, student loans, etc.)"
        value={inputs.monthlyDebts}
        onCommit={(monthlyDebts) => onChange({ monthlyDebts })}
        min={0} max={20000} step={50} fallback={0} prefix="$" compact
      />

      <div className="border-t border-gray-300 pt-3">
        <label className="group flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={inputs.includeSpending}
            onChange={(e) => onChange({ includeSpending: e.target.checked })}
            className="h-4 w-4 cursor-pointer accent-blue-600"
          />
          <span className="text-xs font-medium text-gray-700 group-hover:text-gray-900">
            Factor monthly spending into affordability
          </span>
        </label>
        <div className="ml-6 mt-1 text-xs text-gray-500">
          Checks that you keep enough cash after housing, debts and living expenses.
          Lenders do not use this; they only look at debt-to-income limits.
        </div>
      </div>

      {inputs.includeSpending && (
        <NumberField
          label="Monthly spending (groceries, utilities, gas, etc.)"
          value={inputs.monthlySpending}
          onCommit={(monthlySpending) => onChange({ monthlySpending })}
          min={0} max={20000} step={100} fallback={0} prefix="$" compact
          hint="The average household spends $2,000 to $4,000 a month."
        />
      )}

      <NumberField
        label="Comfortable housing budget"
        value={inputs.comfortPct}
        onCommit={(comfortPct) => onChange({ comfortPct })}
        min={10} max={50} step={1} integer fallback={30} suffix="%" compact
        hint="Share of take-home pay for total housing cost. Default 30%."
      />

      <div>
        <span className="mb-1 block text-xs text-gray-600" id="dti-preset-label">Lender limit</span>
        <div className="flex overflow-hidden rounded-lg border border-gray-300" role="group" aria-labelledby="dti-preset-label">
          {DTI_PRESETS.map((preset, i) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange({ frontDtiPct: preset.frontDtiPct, backDtiPct: preset.backDtiPct })}
              aria-pressed={dtiPresetOf(inputs)?.id === preset.id}
              className={`flex-1 px-2 py-1.5 text-xs font-medium transition-colors ${i > 0 ? 'border-l border-gray-300' : ''}
                ${dtiPresetOf(inputs)?.id === preset.id ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <OptionalNumberField
          label="Housing-only limit (front-end)"
          value={inputs.frontDtiPct}
          onCommit={(frontDtiPct) => onChange({ frontDtiPct })}
          min={10} max={50} suffix="%" placeholder="Off"
        />
        <NumberField
          label="Housing plus debts limit (back-end)"
          value={inputs.backDtiPct}
          onCommit={(backDtiPct) => onChange({ backDtiPct })}
          min={10} max={60} step={1} integer fallback={43} suffix="%" compact
        />
      </div>
      <div className="text-xs text-gray-500">
        Lenders cap the share of gross income that goes to housing plus debts (debt-to-income, DTI). Standard is 43%; the housing-only limit is off.
        The conservative preset uses the older 28/36 rule.
      </div>
    </div>
  )
}
