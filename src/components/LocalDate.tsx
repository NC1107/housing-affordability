import { useEffect, useState } from 'react'
import { formatMetaDate } from '../data/attribution'

interface LocalDateProps {
  /** ISO timestamp of the data build. */
  iso: string | null
  testId?: string
  fallback: string
}

/** Renders the date in the visitor's own time zone once the page loads, with the UTC date as the static fallback. */
export default function LocalDate({ iso, testId, fallback }: LocalDateProps) {
  const [text, setText] = useState(() => formatMetaDate(iso, 'UTC') ?? fallback)

  useEffect(() => {
    setText(formatMetaDate(iso) ?? fallback)
  }, [iso, fallback])

  return (
    <time dateTime={iso ?? undefined} data-testid={testId}>
      {text}
    </time>
  )
}
