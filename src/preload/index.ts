import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS } from '../ipc/contract'
import type { Api } from '../ipc/contract'

const api: Api = {
  recipes: {
    list: (filter) => ipcRenderer.invoke(CHANNELS.recipesList, filter),
    search: (query) => ipcRenderer.invoke(CHANNELS.recipesSearch, query),
    get: (id) => ipcRenderer.invoke(CHANNELS.recipesGet, id),
    create: (input) => ipcRenderer.invoke(CHANNELS.recipesCreate, input),
    update: (id, input) => ipcRenderer.invoke(CHANNELS.recipesUpdate, id, input),
    delete: (id) => ipcRenderer.invoke(CHANNELS.recipesDelete, id),
    move: (input) => ipcRenderer.invoke(CHANNELS.recipesMove, input),
    importFromClipboard: () => ipcRenderer.invoke(CHANNELS.recipesImportFromClipboard),
    importFromPdf: () => ipcRenderer.invoke(CHANNELS.recipesImportFromPdf),
    importFromPhotos: () => ipcRenderer.invoke(CHANNELS.recipesImportFromPhotos),
  },
  images: {
    stageFromFile: () => ipcRenderer.invoke(CHANNELS.imagesStageFromFile),
  },
  categories: {
    list: () => ipcRenderer.invoke(CHANNELS.categoriesList),
    create: (input) => ipcRenderer.invoke(CHANNELS.categoriesCreate, input),
    rename: (id, input) => ipcRenderer.invoke(CHANNELS.categoriesRename, id, input),
    setPicture: (id, image) => ipcRenderer.invoke(CHANNELS.categoriesSetPicture, id, image),
    reorder: (ids) => ipcRenderer.invoke(CHANNELS.categoriesReorder, ids),
    delete: (id) => ipcRenderer.invoke(CHANNELS.categoriesDelete, id),
  },
  bookmarklet: {
    code: () => ipcRenderer.invoke(CHANNELS.bookmarkletCode),
    copy: () => ipcRenderer.invoke(CHANNELS.bookmarkletCopy),
  },
}

contextBridge.exposeInMainWorld('api', api)
