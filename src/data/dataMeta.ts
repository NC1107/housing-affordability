import type { DataMeta } from '../shared/dataContract'
import { readHousingData } from './housingFile'

export { describeVintages, formatMetaDate } from './attribution'

export const EMPTY_DATA_META: DataMeta = { acsVintage: null, hpiYear: null, fetchedAt: null, sources: [] }

/** Data vintages for pages. Throws when the housing data is missing so the build fails instead of publishing blank vintages. */
export function readDataMeta(): DataMeta {
  return { ...EMPTY_DATA_META, ...readHousingData().meta }
}
