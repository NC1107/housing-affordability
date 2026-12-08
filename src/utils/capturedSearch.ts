declare global {
  interface Window {
    /** Query string the inline head script removed from the address bar before third-party scripts ran. */
    __AFFORDZIP_SEARCH__?: string
  }
}

export function readCapturedSearch(): string {
  return window.__AFFORDZIP_SEARCH__ ?? ''
}
