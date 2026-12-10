import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export interface TabDef<T extends string> {
  id: T
  label: string
  /** A count shown beside the label, so a tab with content in it is noticed. */
  badge?: number
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`

interface TabListProps<T extends string> {
  tabs: readonly TabDef<T>[]
  selected: T
  onSelect: (id: T) => void
  /** Accessible name of the tab list. */
  label: string
  /** Makes tab and panel ids unique when several tab lists share a page. */
  idPrefix: string
}

/** WAI-ARIA tabs with automatic activation: arrow keys, Home and End move the selection. */
export function TabList<T extends string>({ tabs, selected, onSelect, label, idPrefix }: TabListProps<T>) {
  const refs = useRef(new Map<T, HTMLButtonElement>())

  function onKeyDown(event: KeyboardEvent) {
    const index = tabs.findIndex((tab) => tab.id === selected)
    const target =
      event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
      : null
    if (target === null) return
    event.preventDefault()
    const next = tabs[target].id
    onSelect(next)
    refs.current.get(next)?.focus()
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex overflow-x-auto border-b border-gray-200">
      {tabs.map((tab) => {
        const active = tab.id === selected
        return (
          <button
            key={tab.id}
            ref={(node) => {
              if (node) refs.current.set(tab.id, node)
              else refs.current.delete(tab.id)
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, tab.id)}
            aria-selected={active}
            aria-controls={panelId(idPrefix, tab.id)}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            className={`ctl -mb-px min-w-0 flex-1 whitespace-nowrap border-b-2 px-2 text-sm sm:px-3 font-semibold transition-colors focus-visible:-outline-offset-2
              ${active ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'}`}
          >
            {tab.label}
            {tab.badge ? <span className="ml-1.5 rounded-full bg-blue-100 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-blue-800"><span className="sr-only"> (</span>{tab.badge}<span className="sr-only"> added)</span></span> : null}
          </button>
        )
      })}
    </div>
  )
}

interface TabPanelProps {
  idPrefix: string
  id: string
  active: boolean
  children: ReactNode
  className?: string
}

export function TabPanel({ idPrefix, id, active, children, className }: TabPanelProps) {
  return (
    <div role="tabpanel" id={panelId(idPrefix, id)} aria-labelledby={tabId(idPrefix, id)} hidden={!active} className={className}>
      {active ? children : null}
    </div>
  )
}
