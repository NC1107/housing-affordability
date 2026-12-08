import { SITE } from '../data/site'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'affordzip-theme'
export const THEME_COLOR: Record<ResolvedTheme, string> = { light: SITE.themeColor, dark: '#0e1420' }

/**
 * Runs in the head before first paint so the page never flashes the wrong theme.
 * It reads only the stored preference and the OS setting, never the URL.
 */
export const THEME_INIT_SCRIPT =
  `(function(){var p=null;try{p=localStorage.getItem('${THEME_STORAGE_KEY}')}catch(e){}` +
  `var d=p==='dark'||(p!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);` +
  `document.documentElement.classList.toggle('dark',d);` +
  `var m=document.querySelector('meta[name=theme-color]');` +
  `if(m)m.setAttribute('content',d?'${THEME_COLOR.dark}':'${THEME_COLOR.light}')})()`

export function parsePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system'
}
