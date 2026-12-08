import { describe, expect, it } from 'vitest'
import { overlayAnchorIndex } from '../layers'

const types = (...t: string[]) => t.map((type) => ({ type }))

describe('overlayAnchorIndex', () => {
  it('goes below the first label layer when labels come last', () => {
    expect(overlayAnchorIndex(types('background', 'fill', 'line', 'symbol', 'symbol'))).toBe(3)
  })

  it('ignores early label layers so roads and boundaries stay beneath the overlay', () => {
    expect(overlayAnchorIndex(types('background', 'fill', 'symbol', 'line', 'line', 'symbol'))).toBe(5)
  })

  it('appends when the style has no labels', () => {
    expect(overlayAnchorIndex(types('background', 'fill'))).toBe(2)
  })
})
