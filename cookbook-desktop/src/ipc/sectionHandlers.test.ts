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

const newSection = (name: string) => ({ name, color: 'sage', image: { kind: 'none' } })

const NAME_MESSAGE = 'Section names must be 1 to 60 characters.'

describe('categories.create', () => {
  it('creates and returns the category appended last', async () => {
    const created = valueOf(await handlers.categoriesCreate(newSection('  Jams ')))
    expect(created.name).toBe('Jams')
    expect(valueOf(handlers.categoriesList()).at(-1)).toEqual({ ...created, recipeCount: 0 })
  })

  it('ignores extra fields', async () => {
    const created = valueOf(await handlers.categoriesCreate({ ...newSection('Jams'), id: 99, position: 0 }))
    expect(created.id).not.toBe(99)
    expect(valueOf(handlers.categoriesList()).at(-1)?.name).toBe('Jams')
  })

  it.each([
    ['empty name', { ...newSection(''), name: '' }],
    ['blank name', newSection('   ')],
    ['61 characters', newSection('a'.repeat(61))],
    ['numeric name', { ...newSection(''), name: 5 }],
    ['null name', { ...newSection(''), name: null }],
    ['missing name', { color: 'sage', image: { kind: 'none' } }],
    ['a bare string', 'Jams'],
    ['null', null],
    ['undefined', undefined],
    ['an array', ['Jams']],
  ])('rejects %s with CATEGORY_NAME_INVALID', async (_label, input) => {
    const error = failureOf(await handlers.categoriesCreate(input))
    expect(error.code).toBe('CATEGORY_NAME_INVALID')
    expect(error.userMessage).toBe(NAME_MESSAGE)
    expect(valueOf(handlers.categoriesList())).toHaveLength(7)
  })

  it.each([
    ['an unknown colour', { ...newSection('Jams'), color: 'teal' }],
    ['a missing colour', { name: 'Jams', image: { kind: 'none' } }],
    ['a missing picture choice', { name: 'Jams', color: 'sage' }],
    ['a keep picture, which only a replace may send', { ...newSection('Jams'), image: { kind: 'keep' } }],
  ])('rejects %s and creates nothing', async (_label, input) => {
    expect(failureOf(await handlers.categoriesCreate(input)).code).toBeTruthy()
    expect(valueOf(handlers.categoriesList())).toHaveLength(7)
  })

  it('stores the chosen colour and shows no picture address without a picture', async () => {
    const created = valueOf(await handlers.categoriesCreate({ ...newSection('Jams'), color: 'stone' }))
    expect(created).toMatchObject({ name: 'Jams', color: 'stone', imageUrl: null })
  })

  it('accepts 1 and 60 characters', async () => {
    expect(valueOf(await handlers.categoriesCreate(newSection('a'))).name).toBe('a')
    expect(valueOf(await handlers.categoriesCreate(newSection('b'.repeat(60)))).name).toHaveLength(60)
  })

  it('refuses a taken name with the section message', async () => {
    const error = failureOf(await handlers.categoriesCreate(newSection('SIDES')))
    expect(error.code).toBe('CATEGORY_NAME_TAKEN')
    expect(error.userMessage).toBe('There is already a section called SIDES.')
  })
})

describe('categories.list', () => {
  it('returns each section with its colour, a null picture address and its recipe count', () => {
    store.recipes.create(recipeInput(store.categoryId('Mains')))
    const listed = valueOf(handlers.categoriesList())
    expect(listed.map((category) => [category.color, category.imageUrl])).toEqual([
      ['sage', null],
      ['wheat', null],
      ['rose', null],
      ['sky', null],
      ['lavender', null],
      ['apricot', null],
      ['mint', null],
    ])
    expect(listed[3]).toMatchObject({ name: 'Mains', recipeCount: 1 })
    expect(Object.keys(listed[0] ?? {})).not.toContain('image')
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
    ['string ids', ['1', '2', '3', '4', '5', '6', '7']],
    ['fractional ids', [1, 2, 3, 4, 5, 6, 1.5]],
    ['zero', [0, 1, 2, 3, 4, 5, 6]],
    ['negative', [-1, 2, 3, 4, 5, 6, 7]],
    ['nested arrays', [[1], 2, 3, 4, 5, 6, 7]],
    ['null entries', [null, 2, 3, 4, 5, 6, 7]],
    ['an empty list', []],
    ['a stale list', [1, 2, 3]],
    ['a duplicate', [1, 1, 3, 4, 5, 6, 7]],
    ['an unknown id', [1, 2, 3, 4, 5, 6, 99]],
  ])('rejects %s with CATEGORY_ORDER_INVALID', (_label, ids) => {
    const error = failureOf(handlers.categoriesReorder(ids))
    expect(error.code).toBe('CATEGORY_ORDER_INVALID')
    expect(valueOf(handlers.categoriesList()).map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES])
  })
})

describe('categories.delete', () => {
  it('deletes an empty category and returns null', async () => {
    expect(valueOf(await handlers.categoriesDelete(store.categoryId('Cocktails')))).toBeNull()
    expect(valueOf(handlers.categoriesList())).toHaveLength(6)
  })

  it.each([['1'], [0], [-1], [2.5], [null], [undefined], [{}], [[1]]])('rejects the id %j with CATEGORY_ID_INVALID', async (id) => {
    expect(failureOf(await handlers.categoriesDelete(id)).code).toBe('CATEGORY_ID_INVALID')
  })

  it('reports not found, not empty and last with their messages', async () => {
    expect(failureOf(await handlers.categoriesDelete(9999)).code).toBe('CATEGORY_NOT_FOUND')
    const mains = store.categoryId('Mains')
    store.recipes.create(recipeInput(mains))
    const notEmpty = failureOf(await handlers.categoriesDelete(mains))
    expect(notEmpty.code).toBe('CATEGORY_NOT_EMPTY')
    expect(notEmpty.userMessage).toBe('Move or delete the recipes in Mains first.')
    for (const category of valueOf(handlers.categoriesList())) if (category.id !== mains) valueOf(await handlers.categoriesDelete(category.id))
    const last = failureOf(await handlers.categoriesDelete(mains))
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
      layout: 'sidebar',
      imageUrl: null,
      totalTime: '30 min',
      yield: '4 servings',
      updatedAt: listed[0]?.updatedAt,
    })
    expect(listed[1]?.imageUrl).toBe(imageUrlOf('recipe', imageId))
    expect(valueOf(handlers.recipesGet(withPicture.id)).imageUrl).toBe(listed[1]?.imageUrl)
  })

  it('filters by category', () => {
    const sides = store.categoryId('Sides')
    store.recipes.create(recipeInput(store.categoryId('Mains'), { title: 'Lemon pie' }))
    store.recipes.create(recipeInput(sides, { title: 'Lemon slaw' }))
    expect(valueOf(handlers.recipesList({ categoryId: sides })).map((summary) => summary.title)).toEqual(['Lemon slaw'])
  })

  it('no longer searches text: a query field is ignored', () => {
    store.recipes.create(recipeInput(store.categoryId('Mains'), { title: 'Lemon pie' }))
    store.recipes.create(recipeInput(store.categoryId('Mains'), { title: 'Stew' }))
    expect(valueOf(handlers.recipesList({ query: 'lemon' }))).toHaveLength(2)
  })

  it('treats no filter, an empty object and extra fields alike', () => {
    store.recipes.create(recipeInput(store.categoryId('Mains')))
    expect(valueOf(handlers.recipesList())).toHaveLength(1)
    expect(valueOf(handlers.recipesList({}))).toHaveLength(1)
    expect(valueOf(handlers.recipesList({ limit: 0 }))).toHaveLength(1)
  })

  it.each([
    ['null', null],
    ['a string', 'soup'],
    ['an array', []],
    ['a string category id', { categoryId: '1' }],
    ['a zero category id', { categoryId: 0 }],
    ['a fractional category id', { categoryId: 1.5 }],
    ['a null category id', { categoryId: null }],
  ])('rejects %s with RECIPE_LIST_INVALID', (_label, filter) => {
    expect(failureOf(handlers.recipesList(filter)).code).toBe('RECIPE_LIST_INVALID')
  })
})

describe('recipes.search', () => {
  const mains = () => store.categoryId('Mains')

  it('returns hits with a picture address and where the text matched', () => {
    const imageId = parseImageId('44444444-4444-4444-8444-444444444444')
    store.recipes.create(recipeInput(mains(), { title: 'Pie', ingredients: ['1 lemon'], image: { kind: 'set', imageId } }))
    const [hit] = valueOf(handlers.recipesSearch('LEMON'))
    expect(hit?.match).toEqual({ kind: 'ingredient', text: '1 lemon' })
    expect(hit?.recipe).toMatchObject({ title: 'Pie', layout: 'sidebar', imageUrl: imageUrlOf('recipe', imageId) })
    expect(Object.keys(hit?.recipe ?? {})).not.toContain('image')
  })

  it('trims and folds the query', () => {
    store.recipes.create(recipeInput(mains(), { title: 'Lemon pie' }))
    expect(valueOf(handlers.recipesSearch('  LÉMON \n'))).toHaveLength(1)
  })

  it('answers a blank query with no hits', () => {
    store.recipes.create(recipeInput(mains(), { title: 'Lemon pie' }))
    expect(valueOf(handlers.recipesSearch('   '))).toEqual([])
  })

  it('cuts the query to 200 characters before matching', () => {
    store.recipes.create(recipeInput(mains(), { title: `${'a'.repeat(200)}b` }))
    expect(valueOf(handlers.recipesSearch(`${'a'.repeat(200)}zzz`))).toHaveLength(1)
  })

  it.each([[null], [undefined], [5], [['soup']], [{ query: 'soup' }]])('rejects the query %j with RECIPE_LIST_INVALID', (query) => {
    expect(failureOf(handlers.recipesSearch(query)).code).toBe('RECIPE_LIST_INVALID')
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

  it('finds a recipe through search by its notes', async () => {
    valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { title: 'Stew', notes: 'Grandma doubles the garlic' })))
    expect(valueOf(handlers.recipesSearch('GARLIC')).map((hit) => [hit.recipe.title, hit.match.kind])).toEqual([['Stew', 'notes']])
  })
})

describe('logging', () => {
  it('logs a rejected call once at warn', async () => {
    failureOf(await handlers.categoriesCreate({ name: '' }))
    expect(logger.entries).toHaveLength(1)
    expect(logger.entries[0]).toMatchObject({ level: 'warn', fields: { operation: 'categories.create', code: 'CATEGORY_NAME_INVALID' } })
  })
})
