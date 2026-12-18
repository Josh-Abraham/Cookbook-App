import { describe, expect, it } from 'vitest'
import { MAIN_WEB_PREFERENCES, MAIN_WINDOW_OPTIONS, blockNavigationAwayFrom } from './mainWindow'

type WillNavigate = (event: { readonly url: string; preventDefault(): void }) => void

function guardedWindow(appPage: string) {
  const subscribed: string[] = []
  let handler: WillNavigate | undefined
  blockNavigationAwayFrom(
    {
      on(event, listener) {
        subscribed.push(event)
        handler = listener
      },
    },
    appPage,
  )
  return {
    subscribed,
    navigatesTo(url: string): boolean {
      let prevented = false
      handler?.({
        url,
        preventDefault: () => {
          prevented = true
        },
      })
      return !prevented
    },
  }
}

describe('main window security settings (criterion 16)', () => {
  it('isolates the renderer', () => {
    expect(MAIN_WEB_PREFERENCES.contextIsolation).toBe(true)
    expect(MAIN_WEB_PREFERENCES.nodeIntegration).toBe(false)
    expect(MAIN_WEB_PREFERENCES.sandbox).toBe(true)
  })

  it('is the constant the window is actually created with', () => {
    expect(MAIN_WINDOW_OPTIONS.webPreferences).toBe(MAIN_WEB_PREFERENCES)
  })
})

describe('blockNavigationAwayFrom', () => {
  it('listens for will-navigate', () => {
    expect(guardedWindow('file:///app/index.html').subscribed).toEqual(['will-navigate'])
  })

  it('allows the app page itself and blocks everything else (file app)', () => {
    const window = guardedWindow('file:///app/index.html')
    expect(window.navigatesTo('file:///app/index.html')).toBe(true)
    expect(window.navigatesTo('file:///etc/passwd')).toBe(false)
    expect(window.navigatesTo('file:///app/other.html')).toBe(false)
    expect(window.navigatesTo('https://evil.example/')).toBe(false)
    expect(window.navigatesTo('javascript:alert(1)')).toBe(false)
    expect(window.navigatesTo('not a url')).toBe(false)
    expect(window.navigatesTo('')).toBe(false)
  })

  it('allows the dev server page and blocks look-alike hosts', () => {
    const window = guardedWindow('http://localhost:5173/')
    expect(window.navigatesTo('http://localhost:5173/')).toBe(true)
    expect(window.navigatesTo('http://localhost:5173.evil.example/')).toBe(false)
    expect(window.navigatesTo('http://localhost:5174/')).toBe(false)
    expect(window.navigatesTo('https://localhost:5173/')).toBe(false)
  })
})
