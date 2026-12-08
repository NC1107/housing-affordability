import type { AffordabilityInputs } from '../../types'
import { DTI_PRESETS, dtiPresetOf } from '../../services/defaults'
import type { LocalCosts } from '../../services/localCosts'
import { calculateMaxHomePrice } from '../../services/mortgage'
import { formatCurrency } from '../../utils/format'
import InfoTip from '../InfoTip'
import ManualPriceField from './ManualPriceField'
import { MoneyField, NumberField, OptionalNumberField } from './fields'

interface AdvancedFieldsProps {
  inputs: AffordabilityInputs
  /** Inputs with the state of residence resolved, used for the calculated maximum shown beside the manual price. */
  effectiveInputs: AffordabilityInputs
  /** Tax and insurance for the area in view, shown as what is used while the fields are empty. */
  local: LocalCosts
  onChange: (patch: Partial<AffordabilityInputs>) => void
}

export default function AdvancedFields({ inputs, effectiveInputs, local, onChange }: AdvancedFieldsProps) {
  const isRent = inputs.tenure === 'rent'

  return (
    <div id="advanced-settings" className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
      {!isRent && (
        <>
          <OptionalNumberField
            label="Property tax rate"
            value={inputs.propertyTaxRate}
            onCommit={(propertyTaxRate) => onChange({ propertyTaxRate })}
            min={0} max={5} suffix="%" placeholder={`Local: ${local.propertyTaxRate.toFixed(2)}`}
            info={<InfoTip term="property-tax-effective-rate" label="About the property tax rate">Leave empty to use each ZIP's county effective rate.</InfoTip>}
          />
          <MoneyField
            label="Annual home insurance"
            value={inputs.annualInsurance}
            onCommit={(annualInsurance) => onChange({ annualInsurance })}
            placeholder={`State average: ${formatCurrency(local.annualInsurance)}`}
            info={<InfoTip term="homeowners-insurance" label="About home insurance">Leave empty to use the state average premium.</InfoTip>}
          />
          <NumberField
            label="Closing costs"
            value={inputs.closingCostPct}
            onCommit={(closingCostPct) => onChange({ closingCostPct })}
            min={0} max={10} step={0.5} fallback={3} suffix="%"
            info={<InfoTip term="closing-costs" />}
          />
          <NumberField
            label="Monthly HOA dues"
            value={inputs.hoaMonthly}
            onCommit={(hoaMonthly) => onChange({ hoaMonthly })}
            min={0} max={5000} step={25} fallback={0} prefix="$"
            info={<InfoTip term="hoa" />}
          />
          <ManualPriceField
            manualMaxPrice={inputs.manualMaxPrice}
            calculatedMaxPrice={calculateMaxHomePrice(effectiveInputs, local)}
            onChange={(manualMaxPrice) => onChange({ manualMaxPrice })}
          />
        </>
      )}

      <div className="border-t border-edge pt-3">
        <label className="group flex cursor-pointer items-center gap-2 py-1">
          <input
            type="checkbox"
            checked={inputs.includeSpending}
            onChange={(e) => onChange({ includeSpending: e.target.checked })}
            className="size-4 cursor-pointer accent-blue-600"
          />
          <span className="text-sm text-gray-800">Factor monthly spending into affordability</span>
          <InfoTip label="About factoring in spending">
            Checks that you keep enough cash after housing, debts and living expenses. Lenders do not use this; they only look at debt-to-income limits.
          </InfoTip>
        </label>
      </div>

      {inputs.includeSpending && (
        <NumberField
          label="Monthly spending (groceries, utilities, gas, etc.)"
          value={inputs.monthlySpending}
          onCommit={(monthlySpending) => onChange({ monthlySpending })}
          min={0} max={20000} step={100} fallback={0} prefix="$"
          info={<InfoTip label="About monthly spending">The average household spends $2,000 to $4,000 a month.</InfoTip>}
        />
      )}

      <NumberField
        label="Comfortable housing budget"
        value={inputs.comfortPct}
        onCommit={(comfortPct) => onChange({ comfortPct })}
        min={10} max={50} step={1} integer fallback={30} suffix="%"
        info={<InfoTip term="comfortable-price" label="About the comfortable budget">Share of take-home pay for total housing cost. Default 30%.</InfoTip>}
      />

      <div>
        <div className="mb-1 flex items-center gap-1">
          <span className="text-xs font-medium text-gray-700" id="dti-preset-label">Lender limit</span>
          <InfoTip term="lender-max" label="About the lender limit">
            Lenders cap the share of gross income that goes to housing plus debts (debt-to-income, DTI). Standard is 43% with the housing-only limit off. The conservative preset uses the older 28/36 rule.
          </InfoTip>
        </div>
        <div className="flex overflow-hidden rounded-lg border border-edge" role="group" aria-labelledby="dti-preset-label">
          {DTI_PRESETS.map((preset, i) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange({ frontDtiPct: preset.frontDtiPct, backDtiPct: preset.backDtiPct })}
              aria-pressed={dtiPresetOf(inputs)?.id === preset.id}
              className={`ctl flex-1 px-2 text-xs font-medium transition-colors ${i > 0 ? 'border-l border-edge' : ''}
                ${dtiPresetOf(inputs)?.id === preset.id ? 'bg-blue-600 text-on-accent' : 'bg-white text-gray-800 hover:bg-gray-50'}`}
            >
              {preset.id === 'conservative' ? 'Conservative' : 'Standard (43%)'}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <OptionalNumberField
          label="Housing limit"
          value={inputs.frontDtiPct}
          onCommit={(frontDtiPct) => onChange({ frontDtiPct })}
          min={10} max={50} suffix="%" placeholder="Off"
          info={<InfoTip term="dti-front" />}
        />
        <NumberField
          label="Total debt limit"
          value={inputs.backDtiPct}
          onCommit={(backDtiPct) => onChange({ backDtiPct })}
          min={10} max={60} step={1} integer fallback={43} suffix="%"
          info={<InfoTip term="dti-back" />}
        />
      </div>
    </div>
  )
}
