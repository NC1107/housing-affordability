export interface AgeRestrictedCommunity {
  /** What the ZIP is known for, as the label names it. */
  community: string
  /** A primary document or the community's own page stating the 55-and-older rule. */
  source: string
}

/**
 * ZIPs where most housing sits in communities limited to residents aged 55 or older, so the median prices
 * do not describe homes a typical buyer can purchase. Curated by hand: no public dataset marks them.
 * Only ZIPs dominated by one such community are listed, because a ZIP that mixes them with ordinary
 * neighborhoods (Leisure World in Aspen Hill MD 20906, Sun City Center FL 33573) would mislabel the rest.
 * A ZIP with an older median age is not listed unless a source says its housing is restricted.
 */
export const AGE_RESTRICTED_ZIPS: Readonly<Record<string, AgeRestrictedCommunity>> = {
  '85351': { community: 'Sun City, AZ', source: 'https://suncityhoa.org/wp-content/uploads/SCHOA-CCRs-FINAL-WEBSITE.pdf' },
  '85373': { community: 'Sun City, AZ', source: 'https://suncityhoa.org/wp-content/uploads/SCHOA-CCRs-FINAL-WEBSITE.pdf' },
  '85375': { community: 'Sun City West, AZ', source: 'https://suncitywest.com/wp-content/uploads/2024/02/CCR-Trifold-Brochure-5_18_26.pdf' },
  '32162': { community: 'The Villages, FL', source: 'https://thevillages.com/faq' },
  '92637': { community: 'Laguna Woods Village, CA', source: 'https://www.lagunawoodsvillage.com' },
  '08757': { community: 'Holiday City, NJ', source: 'https://www.holidaycityatberkeley.com/terms-and-conditions-added-to-the-hcb-rules-and-regulations-bylaws/' },
  '08759': { community: 'Crestwood Village, NJ', source: 'https://manchestertwp.com/wp-content/uploads/2025/08/August-4th-2025-Amended-Meeting-Agenda.pdf' },
}

export function isCuratedAgeRestrictedZip(zip: string): boolean {
  return Object.hasOwn(AGE_RESTRICTED_ZIPS, zip)
}
