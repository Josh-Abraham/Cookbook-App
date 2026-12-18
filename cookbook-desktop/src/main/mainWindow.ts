import { join } from 'node:path'
import type { BrowserWindowConstructorOptions, WebPreferences } from 'electron'

export const MAIN_WEB_PREFERENCES: WebPreferences = {
  preload: join(import.meta.dirname, '../preload/index.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
}

/** The app's book icon; the window and taskbar show it. The packaged installer will need resources/ shipped beside the app. */
export const APP_ICON_PATH = join(import.meta.dirname, '../../resources/icon.png')

export const MAIN_WINDOW_OPTIONS: BrowserWindowConstructorOptions = {
  width: 1280,
  height: 900,
  icon: APP_ICON_PATH,
  webPreferences: MAIN_WEB_PREFERENCES,
}

interface NavigationEmitter {
  on(event: 'will-navigate', listener: (event: { readonly url: string; preventDefault(): void }) => void): unknown
}

function pageKey(address: string): string {
  const url = new URL(address)
  return `${url.protocol}//${url.host}${url.pathname}`
}

/** Blocks any navigation away from the app's own page, such as a dropped link or file. */
export function blockNavigationAwayFrom(contents: NavigationEmitter, appPageUrl: string): void {
  const appPage = pageKey(appPageUrl)
  contents.on('will-navigate', (event) => {
    if (!URL.canParse(event.url) || pageKey(event.url) !== appPage) event.preventDefault()
  })
}
