declare global {
  interface Window {
    /** Share parameters (fragment or older query string) the inline head script removed from the address bar before third-party scripts ran. */
    __AFFORDZIP_SEARCH__?: string
  }
}

export function readCapturedSearch(): string {
  return window.__AFFORDZIP_SEARCH__ ?? ''
}

/**
 * Runs inline in the head before any third-party script. Share state lives in the fragment, which is never
 * sent to a server; the older query form is still read. A plain anchor such as #guide stays in place.
 */
export const CAPTURE_SHARE_SCRIPT =
  "var h=location.hash.slice(1),q=location.search,f=h.indexOf('=')>0;window.__AFFORDZIP_SEARCH__=q||(f?h:'');if(q||f)history.replaceState(null,'',location.pathname+(f?'':location.hash))"

/**
 * A share link pasted into a tab that already shows AffordZip only changes the fragment, so no page load
 * runs the capture script. Loading the page again is the one way to apply it as a fresh visit would.
 */
export function reloadOnShareLink(): () => void {
  const onHashChange = () => {
    if (location.hash.slice(1).indexOf('=') > 0) location.reload()
  }
  window.addEventListener('hashchange', onHashChange)
  return () => window.removeEventListener('hashchange', onHashChange)
}
