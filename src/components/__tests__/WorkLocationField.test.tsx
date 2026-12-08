// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkResolution } from '../../services/workLocation'
import WorkLocationField from '../WorkLocationField'

const resolveWorkInput = vi.fn<(raw: string) => Promise<WorkResolution>>()

vi.mock('../../services/workLocation', () => ({
  resolveWorkInput: (raw: string) => resolveWorkInput(raw),
  resolvePlaceOption: vi.fn(),
}))
vi.mock('../../services/housingData', () => ({ findWorkLocation: async () => null }))

const DENVER = { zip: '80202', lat: 39.7, lon: -105, state: 'CO', name: 'Denver, CO' }
const resolved: WorkResolution = { status: 'resolved', location: DENVER }
const missing: WorkResolution = { status: 'error', message: 'ZIP 00000 is not in our data.' }

function setup() {
  const onCommit = vi.fn(async () => null)
  render(<WorkLocationField id="work" zip={null} onCommit={onCommit} onClear={vi.fn()} />)
  return { input: screen.getByLabelText(/^Work location/), set: screen.getByRole('button', { name: 'Set' }), onCommit }
}

beforeEach(() => resolveWorkInput.mockReset())
afterEach(cleanup)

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
