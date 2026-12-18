import { describe, expect, it } from 'vitest'
import { capturingLogger, openTestStore, recipeInput } from '../testSupport/fixtures'
import { handlersOver } from '../testSupport/handlerSupport'
import { CHANNELS } from './contract'
import { registerHandlers } from './registerHandlers'

type Listener = (event: unknown, ...args: unknown[]) => unknown

describe('registerHandlers with the real section handlers', () => {
  it('forwards the arguments of the list, search, move and category channels', async () => {
    const store = openTestStore()
    const listeners = new Map<string, Listener>()
    registerHandlers({ handle: (channel, listener) => void listeners.set(channel, listener as Listener) }, handlersOver(store, capturingLogger()))
    const call = (channel: string, ...args: unknown[]): unknown => listeners.get(channel)?.({}, ...args)

    const mains = store.categoryId('Mains')
    const sides = store.categoryId('Sides')
    const recipe = store.recipes.create(recipeInput(mains, { title: 'Stew', notes: 'garlic' }))

    expect(call(CHANNELS.recipesList, { categoryId: mains })).toMatchObject({ ok: true, value: [{ title: 'Stew' }] })
    expect(call(CHANNELS.recipesSearch, 'GARLIC')).toMatchObject({ ok: true, value: [{ recipe: { title: 'Stew' }, match: { kind: 'notes' } }] })
    expect(call(CHANNELS.recipesSearch, 'nothing')).toEqual({ ok: true, value: [] })
    expect(call(CHANNELS.recipesMove, { ids: [recipe.id], categoryId: sides })).toEqual({ ok: true, value: null })
    expect(store.recipes.get(recipe.id).categoryId).toBe(sides)
    expect(await call(CHANNELS.categoriesCreate, { name: 'Jams', color: 'sage', image: { kind: 'none' } })).toMatchObject({ ok: true, value: { name: 'Jams' } })
    expect(call(CHANNELS.categoriesRename, sides, { name: 'Salads' })).toMatchObject({ ok: true, value: { name: 'Salads' } })
    expect(await call(CHANNELS.categoriesDelete, sides)).toMatchObject({ ok: false, error: { code: 'CATEGORY_NOT_EMPTY' } })
    const ids = store.categories.list().map((category) => category.id).reverse()
    expect(call(CHANNELS.categoriesReorder, ids)).toEqual({ ok: true, value: null })
    expect(store.categories.list().map((category) => category.id)).toEqual(ids)
    store.db.close()
  })
})
