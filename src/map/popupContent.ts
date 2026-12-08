import type { StateAffordability, ZipTier } from '../types'
import { formatCurrency } from '../utils/format'

function element(tag: string, className?: string, ...children: (string | Node)[]): HTMLElement {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children)
  return node
}

function bold(text: string): HTMLElement {
  return element('strong', undefined, text)
}

export function statePopupContent(info: StateAffordability): HTMLElement {
  const median = (value: number | null) => (value !== null ? formatCurrency(value) : 'No data')
  return element(
    'div',
    undefined,
    bold(info.stateName),
    element('br'),
    `${info.pctAffordable}% affordable or stretch`,
    element('br'),
    `${info.affordableCount + info.stretchCount} / ${info.totalZips} ZIPs`,
    element(
      'div',
      'affordzip-popup-muted',
      `Median home ${median(info.medianHomeValue)}`,
      element('br'),
      `Median rent ${median(info.medianRent)}/mo`,
    ),
  )
}

export interface ZipPopupInfo {
  zip: string
  name: string | undefined
  tier: ZipTier | undefined
  minutes: number | undefined
  rushHour?: boolean
}

export function zipPopupContent({ zip, name, tier, minutes, rushHour = false }: ZipPopupInfo): HTMLElement {
  const root = element('div', undefined, bold(zip))
  if (name) root.append(` ${name}`)
  if (tier) root.append(element('br'), tier)
  if (minutes !== undefined) root.append(element('br'), minutes === 0 ? 'Work ZIP' : rushHour ? `about ${minutes} min drive at rush hour` : `about ${minutes} min drive off-peak`)
  return root
}
