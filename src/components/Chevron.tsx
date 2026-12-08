interface ChevronProps {
  direction: 'up' | 'down' | 'right'
  className?: string
}

const ROTATION = { up: 'rotate-[225deg]', down: 'rotate-45', right: '-rotate-45' } as const

/** Drawn with borders so it needs no glyph, emoji or image and follows the text colour. */
export default function Chevron({ direction, className = '' }: ChevronProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-1.5 shrink-0 border-b-2 border-r-2 border-current transition-transform duration-200 motion-reduce:transition-none ${ROTATION[direction]} ${className}`}
    />
  )
}
