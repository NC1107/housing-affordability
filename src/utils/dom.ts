const TEXT_ENTRY_TYPES = new Set(['text', 'search', 'number', 'tel', 'email', 'url', 'password'])

/** True for controls that raise a soft keyboard; selects, checkboxes and buttons do not. */
export function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && TEXT_ENTRY_TYPES.has(target.type)
}

/**
 * Marks the page with how the visitor last interacted, so script-moved focus can show its ring only
 * for keyboard users. Returns the cleanup.
 */
export function trackInputModality(): () => void {
  const root = document.documentElement
  const keyboard = () => {
    root.dataset.input = 'keyboard'
  }
  const pointer = () => {
    root.dataset.input = 'pointer'
  }
  document.addEventListener('keydown', keyboard, true)
  document.addEventListener('pointerdown', pointer, true)
  return () => {
    document.removeEventListener('keydown', keyboard, true)
    document.removeEventListener('pointerdown', pointer, true)
  }
}
