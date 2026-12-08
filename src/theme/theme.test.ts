import { describe, expect, it } from 'vitest'
import { parsePreference, THEME_INIT_SCRIPT } from './theme'

describe('theme preference', () => {
  it('treats anything but light or dark as the system setting', () => {
    expect(parsePreference('dark')).toBe('dark')
    expect(parsePreference('light')).toBe('light')
    expect(parsePreference('banana')).toBe('system')
    expect(parsePreference(null)).toBe('system')
  })

  it('has a head script that never touches the URL', () => {
    expect(THEME_INIT_SCRIPT).not.toMatch(/location|search|href/)
  })
})
