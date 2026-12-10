// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StreetSuggestion } from '../../shared/address'
import type { WorkResolution } from '../../services/workLocation'
import WorkLocationField from '../WorkLocationField'

const resolveWorkInput = vi.fn<(raw: string) => Promise<WorkResolution>>()

const placeSuggestions = vi.fn<(text: string) => Promise<{ label: string; zips: string[] }[]>>()
const suggestStreets = vi.fn<(text: string, signal?: AbortSignal) => Promise<StreetSuggestion[]>>()
const resolvePlaceOption = vi.fn<(option: { label: string; zips: string[] }) => Promise<WorkResolution>>()
const resolveStreetSuggestion = vi.fn<(street: StreetSuggestion) => Promise<WorkResolution>>()

vi.mock('../../services/workLocation', () => ({
  resolveWorkInput: (raw: string) => resolveWorkInput(raw),
  resolvePlaceOption: (option: { label: string; zips: string[] }) => resolvePlaceOption(option),
  resolveStreetSuggestion: (street: StreetSuggestion) => resolveStreetSuggestion(street),
  placeSuggestions: (text: string) => placeSuggestions(text),
}))
vi.mock('../../services/geocode', () => ({ suggestStreets: (text: string, signal?: AbortSignal) => suggestStreets(text, signal) }))
vi.mock('../../services/housingData', () => ({ findWorkLocation: async () => null }))

const DENVER = { zip: '80202', lat: 39.7, lon: -105, state: 'CO', name: 'Denver, CO' }
const resolved: WorkResolution = { status: 'resolved', location: DENVER }
const missing: WorkResolution = { status: 'error', message: 'ZIP 00000 is not in our data.' }

function setup() {
  const onCommit = vi.fn(async () => null)
  render(<WorkLocationField id="work" zip={null} onCommit={onCommit} onClear={vi.fn()} />)
  return { input: screen.getByLabelText(/^Work location/), set: screen.getByRole('button', { name: 'Set' }), onCommit }
}

beforeEach(() => {
  resolveWorkInput.mockReset()
  placeSuggestions.mockReset().mockResolvedValue([])
  suggestStreets.mockReset().mockResolvedValue([])
  resolvePlaceOption.mockReset()
  resolveStreetSuggestion.mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('WorkLocationField', () => {
  it('keeps an empty status region from the start', () => {
    setup()
    const region = screen.getByRole('status')
    expect(region).toBeEmptyDOMElement()
  })

  it('announces the lookup while it runs and the result after', async () => {
    let finish: (value: WorkResolution) => void = () => {}
    resolveWorkInput.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { input, set } = setup()
    fireEvent.change(input, { target: { value: '80202' } })
    fireEvent.click(set)
    expect(screen.getByRole('status')).toHaveTextContent('Finding')
    await act(async () => finish(resolved))
    expect(screen.getByRole('status')).toHaveTextContent('Using 80202 - Denver, CO')
  })

  it('looks a ZIP up once when blur is followed by a click on Set', async () => {
    resolveWorkInput.mockResolvedValue(resolved)
    const { input, set } = setup()
    fireEvent.change(input, { target: { value: '80202' } })
    fireEvent.blur(input)
    fireEvent.click(set)
    await act(async () => {})
    fireEvent.click(set)
    expect(resolveWorkInput).toHaveBeenCalledTimes(1)
  })

  it('does not look an unknown ZIP up again on every blur', async () => {
    resolveWorkInput.mockResolvedValue(missing)
    const { input } = setup()
    fireEvent.change(input, { target: { value: '00000' } })
    for (let i = 0; i < 3; i++) {
      fireEvent.focus(input)
      fireEvent.blur(input)
      await act(async () => {})
    }
    expect(resolveWorkInput).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toHaveTextContent('not in our data')
  })

  it('looks up changed text again, and lets Set retry text that failed', async () => {
    resolveWorkInput.mockResolvedValue(missing)
    const { input, set } = setup()
    fireEvent.change(input, { target: { value: '00000' } })
    fireEvent.blur(input)
    await act(async () => {})
    fireEvent.change(input, { target: { value: '00001' } })
    fireEvent.blur(input)
    await act(async () => {})
    expect(resolveWorkInput).toHaveBeenCalledTimes(2)
    fireEvent.click(set)
    await act(async () => {})
    expect(resolveWorkInput).toHaveBeenCalledTimes(3)
  })
})

describe('WorkLocationField suggestions', () => {
  const DENVER_OPTION = { label: 'Denver, CO', zips: ['80202'] }
  const K_STREET: StreetSuggestion = { label: 'K Street Northwest, Washington, DC', lat: 38.9, lon: -77.04, zip: null, kind: 'street' }
  const ADDRESS: StreetSuggestion = { label: '1201 K Street Northwest, Washington, DC 20005', lat: 38.9, lon: -77.03, zip: '20005', kind: 'address' }

  async function typeAndWait(input: HTMLElement, value: string) {
    fireEvent.change(input, { target: { value } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
  }

  beforeEach(() => vi.useFakeTimers())

  it('shows nothing until something is typed, then lists cities as the combobox popup', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    const { input } = setup()
    expect(input).toHaveAttribute('role', 'combobox')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    await typeAndWait(input, 'Denv')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).toHaveAttribute('aria-controls', screen.getByRole('listbox').id)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Denver, CO'])
    expect(document.body).toHaveTextContent('1 suggestion available')
    expect(suggestStreets).not.toHaveBeenCalled()
  })

  it('waits for a pause before asking the street service, and asks once for the final text', async () => {
    const { input } = setup()
    for (const value of ['K St', 'K Str', 'K Stre', 'K Street']) {
      fireEvent.change(input, { target: { value } })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
    }
    expect(suggestStreets).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(suggestStreets).toHaveBeenCalledTimes(1)
    expect(suggestStreets.mock.calls[0][0]).toBe('K Street')
  })

  it('never sends a plain city name to the street service', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    const { input } = setup()
    await typeAndWait(input, 'Denver')
    expect(suggestStreets).not.toHaveBeenCalled()
  })

  it('walks the list with the arrow keys, wrapping, and points aria-activedescendant at the choice', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    suggestStreets.mockResolvedValue([K_STREET, ADDRESS])
    const { input } = setup()
    await typeAndWait(input, 'K Street')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(3)
    expect(input).not.toHaveAttribute('aria-activedescendant')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(input).toHaveAttribute('aria-activedescendant', options[2].id)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)
  })

  it('Enter on the highlighted city resolves that city and closes the list', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    resolvePlaceOption.mockResolvedValue(resolved)
    const { input, onCommit } = setup()
    await typeAndWait(input, 'Denv')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    await act(async () => {})
    expect(resolvePlaceOption).toHaveBeenCalledWith(DENVER_OPTION)
    expect(resolveWorkInput).not.toHaveBeenCalled()
    expect(onCommit).toHaveBeenCalledWith('80202')
    expect(input).toHaveValue('Denver, CO')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('picking a street suggestion resolves its coordinates, with no second lookup of the text', async () => {
    suggestStreets.mockResolvedValue([ADDRESS])
    resolveStreetSuggestion.mockResolvedValue(resolved)
    const { input, onCommit } = setup()
    await typeAndWait(input, '1201 K Street')
    fireEvent.mouseDown(screen.getByRole('option', { name: ADDRESS.label }))
    await act(async () => {})
    expect(resolveStreetSuggestion).toHaveBeenCalledWith(ADDRESS)
    expect(resolveWorkInput).not.toHaveBeenCalled()
    expect(onCommit).toHaveBeenCalledWith('80202')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600)
    })
    expect(screen.queryByRole('listbox', { hidden: false })).toBeNull()
    expect(suggestStreets).toHaveBeenCalledTimes(1)
  })

  it('Enter with nothing highlighted submits the typed text instead', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    resolveWorkInput.mockResolvedValue(resolved)
    const { input } = setup()
    await typeAndWait(input, 'Denv')
    fireEvent.keyDown(input, { key: 'Enter' })
    await act(async () => {})
    expect(resolveWorkInput).toHaveBeenCalledWith('Denv')
    expect(resolvePlaceOption).not.toHaveBeenCalled()
  })

  it('Escape closes only the list and keeps the text, and does not reach the dialog behind it', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    const outer = vi.fn()
    document.addEventListener('keydown', outer)
    const { input } = setup()
    await typeAndWait(input, 'Denv')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveValue('Denv')
    expect(outer).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(outer).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', outer)
  })

  it('closes the list on blur and reopens it with the down arrow', async () => {
    placeSuggestions.mockResolvedValue([DENVER_OPTION])
    const { input } = setup()
    await typeAndWait(input, 'Denv')
    fireEvent.blur(input)
    expect(input).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
  })

  it('drops a street answer that arrives after the text changed', async () => {
    let finish: (list: StreetSuggestion[]) => void = () => {}
    suggestStreets.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const { input } = setup()
    await typeAndWait(input, 'K Street')
    fireEvent.change(input, { target: { value: 'Denver' } })
    await act(async () => {
      finish([K_STREET])
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })
})
