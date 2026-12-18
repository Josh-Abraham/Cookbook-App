import type { IpcMain } from 'electron'
import { CHANNELS } from './contract'
import type { Handlers } from './handlers'

/** Binds each handler to its IPC channel. */
export function registerHandlers(ipcMain: Pick<IpcMain, 'handle'>, handlers: Handlers): void {
  ipcMain.handle(CHANNELS.recipesList, (_event, filter: unknown) => handlers.recipesList(filter))
  ipcMain.handle(CHANNELS.recipesSearch, (_event, query: unknown) => handlers.recipesSearch(query))
  ipcMain.handle(CHANNELS.recipesGet, (_event, id: unknown) => handlers.recipesGet(id))
  ipcMain.handle(CHANNELS.recipesCreate, (_event, input: unknown) => handlers.recipesCreate(input))
  ipcMain.handle(CHANNELS.recipesUpdate, (_event, id: unknown, input: unknown) =>
    handlers.recipesUpdate(id, input),
  )
  ipcMain.handle(CHANNELS.recipesDelete, (_event, id: unknown) => handlers.recipesDelete(id))
  ipcMain.handle(CHANNELS.recipesMove, (_event, input: unknown) => handlers.recipesMove(input))
  ipcMain.handle(CHANNELS.recipesImportFromClipboard, () => handlers.recipesImportFromClipboard())
  ipcMain.handle(CHANNELS.recipesImportFromPdf, () => handlers.recipesImportFromPdf())
  ipcMain.handle(CHANNELS.recipesImportFromPhotos, () => handlers.recipesImportFromPhotos())
  ipcMain.handle(CHANNELS.imagesStageFromFile, () => handlers.imagesStageFromFile())
  ipcMain.handle(CHANNELS.categoriesList, () => handlers.categoriesList())
  ipcMain.handle(CHANNELS.categoriesCreate, (_event, input: unknown) => handlers.categoriesCreate(input))
  ipcMain.handle(CHANNELS.categoriesRename, (_event, id: unknown, input: unknown) => handlers.categoriesRename(id, input))
  ipcMain.handle(CHANNELS.categoriesSetPicture, (_event, id: unknown, image: unknown) => handlers.categoriesSetPicture(id, image))
  ipcMain.handle(CHANNELS.categoriesReorder, (_event, ids: unknown) => handlers.categoriesReorder(ids))
  ipcMain.handle(CHANNELS.categoriesDelete, (_event, id: unknown) => handlers.categoriesDelete(id))
  ipcMain.handle(CHANNELS.bookmarkletCode, () => handlers.bookmarkletCode())
  ipcMain.handle(CHANNELS.bookmarkletCopy, () => handlers.bookmarkletCopy())
}
