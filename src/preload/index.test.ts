import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseCategoryId, parseRecipeId } from '../recipes/ids'
import { categoryNameSchema } from '../recipes/category'
import type { Api } from '../ipc/contract'
import { CHANNELS } from '../ipc/contract'

interface Captured {
  api: Api | undefined
  readonly invoke: unknown[][]
}

const captured = vi.hoisted((): Captured => ({ api: undefined, invoke: [] }))

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (_name: string, api: Api) => void (captured.api = api) },
  ipcRenderer: { invoke: (...args: unknown[]) => (captured.invoke.push(args), Promise.resolve({ ok: true, value: null })) },
}))

async function loadApi(): Promise<Api> {
  await import('./index')
  if (captured.api === undefined) throw new Error('api not exposed')
  return captured.api
}

beforeEach(() => {
  captured.invoke.length = 0
})

describe('preload api', () => {
  it('sends each slice 6 call over its channel with its arguments', async () => {
    const api = await loadApi()
    const first = parseCategoryId(2)
    await api.recipes.list({ categoryId: first })
    await api.recipes.search('x')
    await api.recipes.list()
    await api.recipes.move({ ids: [parseRecipeId(7)], categoryId: first })
    await api.categories.list()
    await api.categories.create({ name: categoryNameSchema.parse('A'), color: 'sage', image: { kind: 'none' } })
    await api.categories.rename(first, { name: 'B' })
    await api.categories.setPicture(first, { kind: 'none' })
    await api.categories.reorder([first, parseCategoryId(3)])
    await api.categories.delete(first)
    expect(captured.invoke).toEqual([
      [CHANNELS.recipesList, { categoryId: 2 }],
      [CHANNELS.recipesSearch, 'x'],
      [CHANNELS.recipesList, undefined],
      [CHANNELS.recipesMove, { ids: [7], categoryId: 2 }],
      [CHANNELS.categoriesList],
      [CHANNELS.categoriesCreate, { name: 'A', color: 'sage', image: { kind: 'none' } }],
      [CHANNELS.categoriesRename, 2, { name: 'B' }],
      [CHANNELS.categoriesSetPicture, 2, { kind: 'none' }],
      [CHANNELS.categoriesReorder, [2, 3]],
      [CHANNELS.categoriesDelete, 2],
    ])
  })
})
