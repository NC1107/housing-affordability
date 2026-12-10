import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import type { LiveText } from '../utils/liveMoney'

export type ParseResult<T> = { value: T } | { error: string }

interface Options<T> {
  value: T
  parse: (text: string) => ParseResult<T>
  format: (value: T) => string
  onCommit: (value: T) => void
  delayMs?: number
  /** Rewrites the text on every keystroke, such as adding thousands separators, and says where the caret goes. */
  liveFormat?: (raw: string, caret: number) => LiveText
}

const DEFAULT_DELAY_MS = 250

/**
 * Keeps what the user is typing in local text and commits the parsed value after a pause, on
 * blur and on Enter, so expensive recomputation does not run on every keystroke.
 */
export function useCommittedInput<T>({ value, parse, format, onCommit, delayMs = DEFAULT_DELAY_MS, liveFormat }: Options<T>) {
  const [text, setText] = useState(() => format(value))
  const [error, setError] = useState<string | null>(null)
  const focused = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingCaret = useRef<number | null>(null)
  const latest = useRef({ value, parse, format, onCommit, liveFormat })
  latest.current = { value, parse, format, onCommit, liveFormat }

  // A controlled input jumps its caret to the end when the text changes under it, so put it back beside the number typed.
  useLayoutEffect(() => {
    const caret = pendingCaret.current
    pendingCaret.current = null
    if (caret !== null && inputRef.current === document.activeElement) inputRef.current?.setSelectionRange(caret, caret)
  }, [text])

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
      const typed = e.target.value
      const live = latest.current.liveFormat?.(typed, e.target.selectionStart ?? typed.length)
      const raw = live?.text ?? typed
      pendingCaret.current = live ? live.caret : null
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

  return { error, inputProps: { ref: inputRef, value: text, onChange, onFocus, onBlur, onKeyDown, 'aria-invalid': error !== null } }
}

export function boundedNumberParser(range: { min: number; max: number; integer?: boolean; fallback: number }) {
  return (text: string): ParseResult<number> => {
    const parsed = range.integer ? parseInt(text, 10) : parseFloat(text)
    if (!Number.isFinite(parsed)) return { value: range.fallback }
    return { value: Math.min(range.max, Math.max(range.min, parsed)) }
  }
}
