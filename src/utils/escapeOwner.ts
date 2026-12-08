const OWNERS = [
  '[aria-modal="true"]',
  '[popover]:popover-open',
  '[role="combobox"][aria-expanded="true"]',
  '[aria-label="Map legend"] button[aria-expanded="true"]',
].join(', ')

/** True when something smaller than the panel (a dialog, a tip, the search list, the legend) is open and owns Esc. */
export function escapeOwnedElsewhere(): boolean {
  return document.querySelector(OWNERS) !== null
}
