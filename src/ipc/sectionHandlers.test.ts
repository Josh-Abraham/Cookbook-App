import { beforeEach, describe, expect, it } from 'vitest'
import { parseImageId } from '../images/imageId'
import { imageUrlOf } from '../images/imageUrl'
import { SEEDED_CATEGORY_NAMES, capturingLogger, openTestStore, rawRecipeInput, recipeInput } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { failureOf, handlersOver, valueOf } from '../testSupport/handlerSupport'
import type { Handlers } from './handlers'

let store: TestStore
let logger: CapturingLogger
let handlers: Handlers

beforeEach(() => {
  store = openTestStore()
  logger = capturingLogger()
  handlers = handlersOver(store, logger)
})

const NAME_MESSAGE = 'Section names must be 1 to 60 characters.'

describe('categories.create', () => {
  it('creates and returns the category appended last', () => {
    const created = valueOf(handlers.categoriesCreate({ name: '  Jams ' }))
    expect(created.name).toBe('Jams')
    expect(valueOf(handlers.categoriesList()).at(-1)).toEqual({ ...created, recipeCount: 0 })
  })

  it('ignores extra fields', () => {
    const created = valueOf(handlers.categoriesCreate({ name: 'Jams', id: 99, position: 0 }))
    expect(created.id).not.toBe(99)
    expect(valueOf(handlers.categoriesList()).at(-1)?.name).toBe('Jams')
  })

  it.each([
    ['empty name', { name: '' }],
    ['blank name', { name: '   ' }],
    ['61 characters', { name: 'a'.repeat(61) }],
    ['numeric name', { name: 5 }],
    ['null name', { name: null }],
    ['missing name', {}],
    ['a bare string', 'Jams'],
    ['null', null],
    ['undefined', undefined],
    ['an array', ['Jams']],
  ])('rejects %s with CATEGORY_NAME_INVALID', (_label, input) => {
    const error = failureOf(handlers.categoriesCreate(input))
    expect(error.code).toBe('CATEGORY_NAME_INVALID')
    expect(error.userMessage).toBe(NAME_MESSAGE)
    expect(valueOf(handlers.categoriesList())).toHaveLength(6)
  })

  it('accepts 1 and 60 characters', () => {
    expect(valueOf(handlers.categoriesCreate({ name: 'a' })).name).toBe('a')
    expect(valueOf(handlers.categoriesCreate({ name: 'b'.repeat(60) })).name).toHaveLength(60)
  })

  it('refuses a taken name with the section message', () => {
    const error = failureOf(handlers.categoriesCreate({ name: 'SIDES' }))
    expect(error.code).toBe('CATEGORY_NAME_TAKEN')
    expect(error.userMessage).toBe('There is already a section called SIDES.')
  })
})

describe('categories.rename', () => {
  const sides = (): number => store.categoryId('Sides')

  it('renames, including a case-only change', () => {
    expect(valueOf(handlers.categoriesRename(sides(), { name: 'SIDES' })).name).toBe('SIDES')
  })

  it.each([['1'], [0], [-3], [1.5], [null], [undefined], [Number.NaN], [{}], [[1]]])('rejects the id %j with CATEGORY_ID_INVALID', (id) => {
    expect(failureOf(handlers.categoriesRename(id, { name: 'Ok' })).code).toBe('CATEGORY_ID_INVALID')
  })

  it.each([[{ name: '' }], [{ name: 'a'.repeat(61) }], [{}], [null], ['x']])('rejects the name input %j with CATEGORY_NAME_INVALID', (input) => {
    expect(failureOf(handlers.categoriesRename(sides(), input)).code).toBe('CATEGORY_NAME_INVALID')
  })

  it('reports the id problem before the name problem', () => {
    expect(failureOf(handlers.categoriesRename('x', { name: '' })).code).toBe('CATEGORY_ID_INVALID')
  })

  it('reports CATEGORY_NOT_FOUND for an unknown id', () => {
    expect(failureOf(handlers.categoriesRename(9999, { name: 'Ok' })).code).toBe('CATEGORY_NOT_FOUND')
  })

  it('refuses another category name', () => {
    expect(failureOf(handlers.categoriesRename(sides(), { name: 'mains' })).code).toBe('CATEGORY_NAME_TAKEN')
  })
})

describe('categories.reorder', () => {
  it('reorders to the given list and returns null', () => {
    const reversed = valueOf(handlers.categoriesList()).map((category) => category.id).reverse()
    expect(valueOf(handlers.categoriesReorder(reversed))).toBeNull()
    expect(valueOf(handlers.categoriesList()).map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES].reverse())
  })

  it.each([
    ['a string', '1,2,3'],
    ['null', null],
    ['undefined', undefined],
    ['an object', {}],
    ['string ids', ['1', '2', '3', '4', '5', '6']],
    ['fractional ids', [1, 2, 3, 4, 5, 1.5]],
    ['zero', [0, 1, 2, 3, 4, 5]],
    ['negative', [-1, 2, 3, 4, 5, 6]],
    ['nested arrays', [[1], 2, 3, 4, 5, 6]],
    ['null entries', [null, 2, 3, 4, 5, 6]],
    ['an empty list', []],
    ['a stale list', [1, 2, 3]],
    ['a duplicate', [1, 1, 3, 4, 5, 6]],
    ['an unknown id', [1, 2, 3, 4, 5, 99]],
  ])('rejects %s with CATEGORY_ORDER_INVALID', (_label, ids) => {
    const error = failureOf(handlers.categoriesReorder(ids))
    expect(error.code).toBe('CATEGORY_ORDER_INVALID')
    expect(valueOf(handlers.categoriesList()).map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES])
  })
})

describe('categories.delete', () => {
  it('deletes an empty category and returns null', () => {
    expect(valueOf(handlers.categoriesDelete(store.categoryId('Cocktails')))).toBeNull()
    expect(valueOf(handlers.categoriesList())).toHaveLength(5)
  })

  it.each([['1'], [0], [-1], [2.5], [null], [undefined], [{}], [[1]]])('rejects the id %j with CATEGORY_ID_INVALID', (id) => {
    expect(failureOf(handlers.categoriesDelete(id)).code).toBe('CATEGORY_ID_INVALID')
  })

  it('reports not found, not empty and last with their messages', () => {
    expect(failureOf(handlers.categoriesDelete(9999)).code).toBe('CATEGORY_NOT_FOUND')
    const mains = store.categoryId('Mains')
    store.recipes.create(recipeInput(mains))
    const notEmpty = failureOf(handlers.categoriesDelete(mains))
    expect(notEmpty.code).toBe('CATEGORY_NOT_EMPTY')
    expect(notEmpty.userMessage).toBe('Move or delete the recipes in Mains first.')
    for (const category of valueOf(handlers.categoriesList())) if (category.id !== mains) valueOf(handlers.categoriesDelete(category.id))
    const last = failureOf(handlers.categoriesDelete(mains))
    expect(last.code).toBe('CATEGORY_LAST')
    expect(last.userMessage).toBe('A cookbook needs at least one section.')
  })
})

describe('recipes.list', () => {
  it('returns summaries with a picture address from the shared mapping', () => {
    const mains = store.categoryId('Mains')
    const imageId = parseImageId('44444444-4444-4444-8444-444444444444')
    const withPicture = store.recipes.create(recipeInput(mains, { title: 'Pic', image: { kind: 'set', imageId } }))
    store.recipes.create(recipeInput(mains, { title: 'Bare' }))
    const listed = valueOf(handlers.recipesList())
    expect(listed.map((summary) => summary.title)).toEqual(['Bare', 'Pic'])
    expect(listed[0]).toEqual({
      id: listed[0]?.id,
      title: 'Bare',
      categoryId: mains,
      imageUrl: null,
      totalTime: '30 min',
      yield: '4 servings',
      updatedAt: listed[0]?.updatedAt,
    })
    expect(listed[1]?.imageUrl).toBe(imageUrlOf('recipe', imageId))
    expect(valueOf(handlers.recipesGet(withPicture.id)).imageUrl).toBe(listed[1]?.imageUrl)
  })

  it('filters by category and query together', () => {
    const sides = store.categoryId('Sides')
    store.recipes.create(recipeInput(store.categoryId('Mains'), { title: 'Lemon pie' }))
    store.recipes.create(recipeInput(sides, { title: 'Lemon slaw' }))
    expect(valueOf(handlers.recipesList({ categoryId: sides, query: ' LÉMON ' })).map((summary) => summary.title)).toEqual(['Lemon slaw'])
  })

  it('treats no filter, an empty object and extra fields alike', () => {
    store.recipes.create(recipeInput(store.categoryId('Mains')))
    expect(valueOf(handlers.recipesList())).toHaveLength(1)
    expect(valueOf(handlers.recipesList({}))).toHaveLength(1)
    expect(valueOf(handlers.recipesList({ limit: 0, query: '' }))).toHaveLength(1)
  })

  it('cuts the query to 200 characters before matching', () => {
    store.recipes.create(recipeInput(store.categoryId('Mains'), { title: `${'a'.repeat(200)}b` }))
    expect(valueOf(handlers.recipesList({ query: `${'a'.repeat(200)}zzz` }))).toHaveLength(1)
  })

  it.each([
    ['null', null],
    ['a string', 'soup'],
    ['an array', []],
    ['a string category id', { categoryId: '1' }],
    ['a zero category id', { categoryId: 0 }],
    ['a fractional category id', { categoryId: 1.5 }],
    ['a null category id', { categoryId: null }],
    ['a numeric query', { query: 5 }],
    ['a null query', { query: null }],
  ])('rejects %s with RECIPE_LIST_INVALID', (_label, filter) => {
    expect(failureOf(handlers.recipesList(filter)).code).toBe('RECIPE_LIST_INVALID')
  })
})

describe('recipes.move', () => {
  it('moves recipes and returns null', () => {
    const recipe = store.recipes.create(recipeInput(store.categoryId('Mains')))
    const sides = store.categoryId('Sides')
    expect(valueOf(handlers.recipesMove({ ids: [recipe.id], categoryId: sides }))).toBeNull()
    expect(valueOf(handlers.recipesGet(recipe.id)).categoryId).toBe(sides)
  })

  it('ignores extra fields and accepts 500 ids but not 501', () => {
    const sides = store.categoryId('Sides')
    const ids = Array.from({ length: 501 }, (_, index) => index + 1)
    expect(failureOf(handlers.recipesMove({ ids, categoryId: sides })).code).toBe('RECIPE_MOVE_INVALID')
    const recipe = store.recipes.create(recipeInput(store.categoryId('Mains')))
    expect(valueOf(handlers.recipesMove({ ids: [recipe.id], categoryId: sides, extra: true }))).toBeNull()
  })

  it.each([
    ['null', null],
    ['no fields', {}],
    ['an empty id list', { ids: [], categoryId: 1 }],
    ['missing ids', { categoryId: 1 }],
    ['missing category', { ids: [1] }],
    ['ids that are not an array', { ids: 1, categoryId: 1 }],
    ['string ids', { ids: ['1'], categoryId: 1 }],
    ['fractional ids', { ids: [1.5], categoryId: 1 }],
    ['zero id', { ids: [0], categoryId: 1 }],
    ['null ids entry', { ids: [null], categoryId: 1 }],
    ['string category', { ids: [1], categoryId: '1' }],
    ['zero category', { ids: [1], categoryId: 0 }],
    ['fractional category', { ids: [1], categoryId: 1.5 }],
  ])('rejects %s with RECIPE_MOVE_INVALID', (_label, input) => {
    expect(failureOf(handlers.recipesMove(input)).code).toBe('RECIPE_MOVE_INVALID')
  })

  it('reports an unknown recipe or category without moving anything', () => {
    const recipe = store.recipes.create(recipeInput(store.categoryId('Mains')))
    const sides = store.categoryId('Sides')
    expect(failureOf(handlers.recipesMove({ ids: [recipe.id, 9999], categoryId: sides })).code).toBe('RECIPE_NOT_FOUND')
    expect(failureOf(handlers.recipesMove({ ids: [recipe.id], categoryId: 9999 })).code).toBe('CATEGORY_NOT_FOUND')
    expect(valueOf(handlers.recipesGet(recipe.id)).categoryId).toBe(store.categoryId('Mains'))
  })
})

describe('notes at the boundary', () => {
  const mains = (): number => store.categoryId('Mains')

  it('creates, updates and reads notes trimmed', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { notes: '  more garlic  ' })))
    expect(created.notes).toBe('more garlic')
    const updated = valueOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { notes: '' })))
    expect(updated.notes).toBe('')
  })

  it('accepts 10000 characters and rejects 10001, on create and on update', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { notes: 'n'.repeat(10000) })))
    expect(failureOf(await handlers.recipesCreate(rawRecipeInput(mains(), { notes: 'n'.repeat(10001) }))).code).toBe('RECIPE_INVALID')
    expect(failureOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { notes: 'n'.repeat(10001) }))).code).toBe('RECIPE_INVALID')
  })

  it('counts the trimmed length', async () => {
    const padded = ` ${'n'.repeat(10000)} `
    expect(valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { notes: padded }))).notes).toHaveLength(10000)
  })

  it.each([['missing', undefined], ['null', null], ['a number', 5], ['an array', ['x']]])('rejects %s notes on create and update', async (_label, notes) => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains())))
    expect(failureOf(await handlers.recipesCreate(rawRecipeInput(mains(), { notes }))).code).toBe('RECIPE_INVALID')
    expect(failureOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { notes }))).code).toBe('RECIPE_INVALID')
  })

  it('finds a recipe through the list by its notes', async () => {
    valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { title: 'Stew', notes: 'Grandma doubles the garlic' })))
    expect(valueOf(handlers.recipesList({ query: 'GARLIC' })).map((summary) => summary.title)).toEqual(['Stew'])
  })
})

describe('logging', () => {
  it('logs a rejected call once at warn', () => {
    failureOf(handlers.categoriesCreate({ name: '' }))
    expect(logger.entries).toHaveLength(1)
    expect(logger.entries[0]).toMatchObject({ level: 'warn', fields: { operation: 'categories.create', code: 'CATEGORY_NAME_INVALID' } })
  })
})
