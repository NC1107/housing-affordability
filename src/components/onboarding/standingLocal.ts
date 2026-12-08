import { getLocalCostTables } from '../../services/housingData'
import { resolveLocalCosts } from '../../services/localCosts'
import type { AffordabilityInputs, TierEntry } from '../../types'

/** Property tax and insurance for the place the map would use: the chosen state, else the work ZIP's. */
export function standingLocalCosts(inputs: AffordabilityInputs, entries: readonly TierEntry[], workZip: string | null) {
  const workState = workZip ? entries.find((entry) => entry.zip === workZip)?.state : undefined
  return resolveLocalCosts({ state: inputs.residenceState ?? workState ?? undefined }, getLocalCostTables())
}
