import type { MenuItemConstructorOptions } from 'electron'
import type { CookbookMenuActions } from '../backup/cookbookMenuActions'

/** The application menu: the standard Edit, View and Window menus plus a File menu with the cookbook export and import. */
export function appMenuTemplate(platform: NodeJS.Platform, actions: CookbookMenuActions): MenuItemConstructorOptions[] {
  const fileMenu: MenuItemConstructorOptions = {
    label: 'File',
    submenu: [
      { label: 'Export cookbook…', click: () => void actions.exportCookbook() },
      { label: 'Import cookbook…', click: () => void actions.importCookbook() },
      { type: 'separator' },
      platform === 'darwin' ? { role: 'close' } : { role: 'quit' },
    ],
  }
  const standard: MenuItemConstructorOptions[] = [{ role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]
  return platform === 'darwin' ? [{ role: 'appMenu' }, fileMenu, ...standard] : [fileMenu, ...standard]
}
