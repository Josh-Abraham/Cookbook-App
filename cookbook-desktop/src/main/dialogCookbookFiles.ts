import { dialog } from 'electron'
import type { BrowserWindow, MessageBoxOptions, OpenDialogOptions, SaveDialogOptions } from 'electron'
import type { CookbookDialogs, CookbookMessages } from '../backup/cookbookPorts'

const FILTERS = [{ name: 'Cookbook files', extensions: ['cookbook'] }]

const EXPORT_OPTIONS: SaveDialogOptions = {
  title: 'Export cookbook',
  defaultPath: 'My cookbook.cookbook',
  filters: FILTERS,
}

const IMPORT_OPTIONS: OpenDialogOptions = {
  title: 'Import cookbook',
  properties: ['openFile'],
  filters: FILTERS,
}

/** The native save and open dialogs for .cookbook files, and the message boxes that report the outcome, modal to the main window. */
export function createCookbookDialogs(mainWindow: () => BrowserWindow | null): CookbookDialogs & CookbookMessages {
  const showMessage = async (options: MessageBoxOptions): Promise<void> => {
    const window = mainWindow()
    if (window === null) await dialog.showMessageBox(options)
    else await dialog.showMessageBox(window, options)
  }
  return {
    async chooseExportTarget() {
      const window = mainWindow()
      const result = window === null ? await dialog.showSaveDialog(EXPORT_OPTIONS) : await dialog.showSaveDialog(window, EXPORT_OPTIONS)
      return result.canceled || result.filePath === '' ? null : result.filePath
    },
    async chooseImportSource() {
      const window = mainWindow()
      const result = window === null ? await dialog.showOpenDialog(IMPORT_OPTIONS) : await dialog.showOpenDialog(window, IMPORT_OPTIONS)
      return result.canceled ? null : (result.filePaths[0] ?? null)
    },
    showInfo: (text) => showMessage({ type: 'info', message: text }),
    showError: (text) => showMessage({ type: 'error', message: text }),
  }
}
