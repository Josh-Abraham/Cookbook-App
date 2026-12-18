import { describe, expect, it } from 'vitest'
import { parseCategoryId, parseRecipeId } from '../recipes/ids'
import type { RecipeView } from './contract'
import { CHANNELS } from './contract'
import { registerHandlers } from './registerHandlers'
import type { Handlers } from './handlers'

type Listener = (event: unknown, ...args: unknown[]) => unknown

describe('registerHandlers', () => {
  it('binds every channel to the matching handler and forwards its arguments', () => {
    const listeners = new Map<string, Listener>()
    const calls: string[] = []
    const note = (name: string, args: readonly unknown[]): void => {
      calls.push(`${name}(${args.map((arg) => JSON.stringify(arg)).join(',')})`)
    }
    const recipe: RecipeView = {
      id: parseRecipeId(1),
      title: 'T',
      categoryId: parseCategoryId(1),
      layout: 'sidebar',
      totalTime: '',
      yield: '',
      ingredients: [],
      instructions: [],
      notes: '',
      imageUrl: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const section = { id: parseCategoryId(1), name: 'N', color: 'sage', imageUrl: null } as const
    const draft = { title: 'T', totalTime: '', yield: '', ingredients: [], instructions: [], notes: '' }
    const handlers: Handlers = {
      recipesList: () => (note('list', []), { ok: true, value: [] }),
      recipesSearch: () => ({ ok: true, value: [] }),
      recipesGet: (id) => (note('get', [id]), { ok: true, value: recipe }),
      recipesCreate: (input) => (note('create', [input]), Promise.resolve({ ok: true, value: recipe })),
      recipesUpdate: (id, input) => (note('update', [id, input]), Promise.resolve({ ok: true, value: recipe })),
      recipesDelete: (id) => (note('delete', [id]), Promise.resolve({ ok: true, value: null })),
      recipesMove: () => ({ ok: true, value: null }),
      recipesImportFromClipboard: () => (note('importClipboard', []), Promise.resolve({ ok: true, value: { kind: 'complete', draft, source: 'clipboard' } })),
      recipesImportFromPdf: () => (note('importPdf', []), Promise.resolve({ ok: true, value: { kind: 'cancelled' } })),
      recipesImportFromPhotos: () => (note('importPhotos', []), Promise.resolve({ ok: true, value: { kind: 'cancelled' } })),
      imagesStageFromFile: () => (note('stageFromFile', []), Promise.resolve({ ok: true, value: { kind: 'cancelled' } })),
      categoriesList: () => (note('categories', []), { ok: true, value: [] }),
      categoriesCreate: () => Promise.resolve({ ok: true, value: section }),
      categoriesRename: () => ({ ok: true, value: section }),
      categoriesSetPicture: () => Promise.resolve({ ok: true, value: section }),
      categoriesReorder: () => ({ ok: true, value: null }),
      categoriesDelete: () => Promise.resolve({ ok: true, value: null }),
      bookmarkletCode: () => (note('bookmarkletCode', []), { ok: true, value: 'javascript:0' }),
      bookmarkletCopy: () => (note('bookmarkletCopy', []), Promise.resolve({ ok: true, value: null })),
    }
    registerHandlers({ handle: (channel, listener) => void listeners.set(channel, listener as Listener) }, handlers)

    expect([...listeners.keys()].sort()).toEqual(Object.values(CHANNELS).sort())
    listeners.get(CHANNELS.recipesList)?.({})
    listeners.get(CHANNELS.recipesGet)?.({}, 3)
    listeners.get(CHANNELS.recipesCreate)?.({}, { a: 1 })
    listeners.get(CHANNELS.recipesUpdate)?.({}, 4, { b: 2 })
    listeners.get(CHANNELS.recipesDelete)?.({}, 5)
    listeners.get(CHANNELS.categoriesList)?.({})
    listeners.get(CHANNELS.recipesImportFromClipboard)?.({})
    listeners.get(CHANNELS.bookmarkletCode)?.({})
    listeners.get(CHANNELS.bookmarkletCopy)?.({})
    expect(calls).toEqual([
      'list()',
      'get(3)',
      'create({"a":1})',
      'update(4,{"b":2})',
      'delete(5)',
      'categories()',
      'importClipboard()',
      'bookmarkletCode()',
      'bookmarkletCopy()',
    ])
  })
})
