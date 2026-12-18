import type { MenuItemConstructorOptions } from 'electron'
import { describe, expect, it } from 'vitest'
import type { CookbookMenuActions } from '../backup/cookbookMenuActions'
import { appMenuTemplate } from './appMenu'

function actionsRecording(calls: string[]): CookbookMenuActions {
  return {
    exportCookbook: () => Promise.resolve(void calls.push('export')),
    importCookbook: () => Promise.resolve(void calls.push('import')),
  }
}

function fileItems(platform: NodeJS.Platform, calls: string[]): MenuItemConstructorOptions[] {
  const file = appMenuTemplate(platform, actionsRecording(calls)).find((menu) => menu.label === 'File')
  const submenu = file?.submenu
  if (!Array.isArray(submenu)) throw new Error('no File menu')
  return submenu
}

describe.each<NodeJS.Platform>(['win32', 'darwin'])('File menu on %s', (platform) => {
  it('has the export and import items that run the cookbook actions', () => {
    const calls: string[] = []
    const items = fileItems(platform, calls)
    const exportItem = items.find((item) => item.label === 'Export cookbook…')
    const importItem = items.find((item) => item.label === 'Import cookbook…')
    expect(exportItem).toBeDefined()
    expect(importItem).toBeDefined()
    for (const item of [exportItem, importItem]) {
      if (item?.click === undefined) throw new Error('item has no click handler')
      Reflect.apply(item.click, item, [])
    }
    expect(calls).toEqual(['export', 'import'])
  })

  it('keeps the standard edit, view and window menus', () => {
    const roles = appMenuTemplate(platform, actionsRecording([])).map((menu) => menu.role)
    expect(roles).toEqual(expect.arrayContaining(['editMenu', 'viewMenu', 'windowMenu']))
  })
})

describe('platform differences', () => {
  it('puts the app menu first on macOS only', () => {
    expect(appMenuTemplate('darwin', actionsRecording([]))[0]?.role).toBe('appMenu')
    expect(appMenuTemplate('win32', actionsRecording([]))[0]?.label).toBe('File')
  })
})
