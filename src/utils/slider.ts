const THUMB_PX = 16

/** CSS left offset of a tick under a range input, accounting for the thumb travelling inside the track. */
export function sliderTickLeft(value: number, min: number, max: number): string {
  const fraction = (value - min) / (max - min)
  return `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${fraction})`
}
