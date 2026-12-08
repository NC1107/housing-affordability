import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'

export type ParseResult<T> = { value: T } | { error: string }

interface Options<T> {
  value: T
  parse: (text: string) => ParseResult<T>
  format: (value: T) => string
  onCommit: (value: T) => void
  delayMs?: number
}

const DEFAULT_DELAY_MS = 250

/**
 * Keeps what the user is typing in local text and commits the parsed value after a pause, on
 * blur and on Enter, so expensive recomputation does not run on every keystroke.
 */
export function useCommittedInput<T>({ value, parse, format, onCommit, delayMs = DEFAULT_DELAY_MS }: Options<T>) {
  const [text, setText] = useState(() => format(value))
  const [error, setError] = useState<string | null>(null)
  const focused = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const latest = useRef({ value, parse, format, onCommit })
  latest.current = { value, parse, format, onCommit }

  useEffect(() => {
    if (!focused.current) {
      setText(latest.current.format(value))
      setError(null)
    }
  }, [value])

  useEffect(() => () => clearTimeout(timer.current), [])

  const commit = useCallback((raw: string): ParseResult<T> => {
    clearTimeout(timer.current)
    const result = latest.current.parse(raw)
    if ('error' in result) {
      setError(result.error)
    } else {
      setError(null)
      if (result.value !== latest.current.value) latest.current.onCommit(result.value)
    }
    return result
  }, [])

  const onChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value
      setText(raw)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => commit(raw), delayMs)
    },
    [commit, delayMs],
  )

  const onFocus = useCallback(() => {
    focused.current = true
  }, [])

  const onBlur = useCallback(
    (e: { target: { value: string } }) => {
      focused.current = false
      const result = commit(e.target.value)
      if ('value' in result) setText(latest.current.format(result.value))
    },
    [commit],
  )

  // Enter commits but keeps focus, so a keyboard user is not dropped onto the page behind a dialog.
  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== 'Enter') return
      const result = commit(e.currentTarget.value)
      if ('value' in result) setText(latest.current.format(result.value))
    },
    [commit],
  )

  return { error, inputProps: { value: text, onChange, onFocus, onBlur, onKeyDown, 'aria-invalid': error !== null } }
}

export function boundedNumberParser(range: { min: number; max: number; integer?: boolean; fallback: number }) {
  return (text: string): ParseResult<number> => {
    const parsed = range.integer ? parseInt(text, 10) : parseFloat(text)
    if (!Number.isFinite(parsed)) return { value: range.fallback }
    return { value: Math.min(range.max, Math.max(range.min, parsed)) }
  }
}
