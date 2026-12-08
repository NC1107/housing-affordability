import { describe, expect, it } from 'vitest'
import { CAPTURE_SHARE_SCRIPT } from '../capturedSearch'

function run(search: string, hash: string) {
  const win: { __AFFORDZIP_SEARCH__?: string } = {}
  const calls: string[] = []
  const location = { search, hash, pathname: '/' }
  const history = { replaceState: (_s: unknown, _t: string, url: string) => calls.push(url) }
  new Function('window', 'location', 'history', CAPTURE_SHARE_SCRIPT)(win, location, history)
  return { captured: win.__AFFORDZIP_SEARCH__, url: calls[0] }
}

describe('share parameter capture', () => {
  it('captures and clears a fragment share link', () => {
    expect(run('', '#inc=90000&cash=20000')).toEqual({ captured: 'inc=90000&cash=20000', url: '/' })
  })

  it('still captures and clears an older query-string link', () => {
    expect(run('?inc=90000', '')).toEqual({ captured: '?inc=90000', url: '/' })
  })

  it('leaves a plain anchor such as #guide alone', () => {
    expect(run('', '#guide')).toEqual({ captured: '', url: undefined })
  })

  it('keeps a plain anchor when only the query carried the share state', () => {
    expect(run('?inc=90000', '#guide')).toEqual({ captured: '?inc=90000', url: '/#guide' })
  })
})
