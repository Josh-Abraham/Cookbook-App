import { dialog } from 'electron'
import type { BrowserWindow, OpenDialogOptions } from 'electron'
import type { FilePicker } from '../importing/files/filePicker'

const PDF_OPTIONS: OpenDialogOptions = {
  title: 'Import a recipe from a PDF',
  properties: ['openFile'],
  filters: [{ name: 'PDF documents', extensions: ['pdf'] }],
}

const PHOTO_FILTERS: OpenDialogOptions['filters'] = [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }]

const PHOTO_OPTIONS: OpenDialogOptions = {
  title: 'Import a recipe from photos',
  properties: ['openFile', 'multiSelections'],
  filters: PHOTO_FILTERS,
}

const PICTURE_OPTIONS: OpenDialogOptions = {
  title: 'Choose a picture for the recipe',
  properties: ['openFile'],
  filters: PHOTO_FILTERS,
}

/** The native open-file dialog, modal to the main window while it is open. */
export function createDialogFilePicker(mainWindow: () => BrowserWindow | null): FilePicker {
  const showDialog = async (options: OpenDialogOptions): Promise<ReadonlyArray<string> | null> => {
    const window = mainWindow()
    const result = window === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options)
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths
  }
  return {
    async pickPdf() {
      const paths = await showDialog(PDF_OPTIONS)
      const path = paths?.[0]
      return path === undefined ? null : { path }
    },
    async pickPhotos() {
      const paths = await showDialog(PHOTO_OPTIONS)
      return paths === null ? null : paths.map((path) => ({ path }))
    },
    async pickPicture() {
      const path = (await showDialog(PICTURE_OPTIONS))?.[0]
      return path === undefined ? null : { path }
    },
  }
}
