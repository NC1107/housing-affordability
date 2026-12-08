import type { AffordabilityInputs } from '../../types'
import { NumberField } from './fields'

interface AdvancedFieldsProps {
  inputs: AffordabilityInputs
  onChange: (patch: Partial<AffordabilityInputs>) => void
}

export default function AdvancedFields({ inputs, onChange }: AdvancedFieldsProps) {
  const isRent = inputs.tenure === 'rent'

  return (
    <div id="advanced-settings" className="space-y-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3">
      {!isRent && (
        <>
          <NumberField
            label="Property tax rate"
            value={inputs.propertyTaxRate}
            onCommit={(propertyTaxRate) => onChange({ propertyTaxRate })}
            min={0} max={5} step={0.1} fallback={0} suffix="%" compact
            hint="National average is about 1.1%. NJ is about 2.5%, HI about 0.3%."
          />
          <NumberField
            label="Annual home insurance"
            value={inputs.annualInsurance}
            onCommit={(annualInsurance) => onChange({ annualInsurance })}
            min={0} max={10000} step={100} fallback={0} prefix="$" compact
            hint="National average is about $1,500 a year."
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

      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Housing-only limit (front-end)"
          value={inputs.frontDtiPct}
          onCommit={(frontDtiPct) => onChange({ frontDtiPct })}
          min={10} max={50} step={1} integer fallback={28} suffix="%" compact
        />
        <NumberField
          label="Housing plus debts limit (back-end)"
          value={inputs.backDtiPct}
          onCommit={(backDtiPct) => onChange({ backDtiPct })}
          min={10} max={60} step={1} integer fallback={36} suffix="%" compact
        />
      </div>
      <div className="text-xs text-gray-500">
        Lenders cap these shares of gross income (debt-to-income, DTI). The usual limits are 28 and 36.
      </div>
    </div>
  )
}
