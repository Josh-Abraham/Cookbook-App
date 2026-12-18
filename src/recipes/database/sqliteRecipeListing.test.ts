import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseCategoryId, parseRecipeId } from '../ids'
import { parseImageId } from '../../images/imageId'
import type { RecipeId } from '../ids'
import { parseRecipeFilter } from '../recipeListing'
import { AppError } from '../../errors/appError'
import { openTestStore, recipeInput, summaryOf } from '../../testSupport/fixtures'
import type { TestStore } from '../../testSupport/fixtures'

let store: TestStore

beforeEach(() => {
  store = openTestStore()
})
afterEach(() => {
  store.db.close()
})

function appErrorOf(action: () => unknown): AppError {
  try {
    action()
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected the action to throw')
}

const mains = (): ReturnType<TestStore['categoryId']> => store.categoryId('Mains')

function add(title: string, extra: Parameters<typeof recipeInput>[1] = {}): RecipeId {
  return store.recipes.create(recipeInput(mains(), { title, ...extra })).id
}

const titlesFor = (query: string, categoryId?: ReturnType<TestStore['categoryId']>): string[] =>
  store.recipes
    .list(parseRecipeFilter({ query, ...(categoryId === undefined ? {} : { categoryId }) }))
    .map((summary) => summary.title)

describe('list ordering, shape and category filter', () => {
  it('orders by title ignoring case, then by id', () => {
    const banana = add('banana')
    const upperApple = add('Apple')
    const lowerApple = add('apple')
    const cherry = add('Cherry')
    expect(store.recipes.list().map((summary) => summary.id)).toEqual([upperApple, lowerApple, banana, cherry])
  })

  it('returns summaries with exactly the summary fields and no rows', () => {
    const recipe = store.recipes.create(recipeInput(mains(), { notes: 'n' }))
    const [only] = store.recipes.list()
    expect(only).toEqual(summaryOf(recipe))
    expect(Object.keys(only ?? {}).sort()).toEqual(['categoryId', 'id', 'image', 'title', 'totalTime', 'updatedAt', 'yield'])
  })

  it('carries the stored picture on the summary', () => {
    const imageId = parseImageId('33333333-3333-4333-8333-333333333333')
    store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId } }))
    expect(store.recipes.list()[0]?.image).toBe(imageId)
  })

  it('filters by category', () => {
    const sides = store.categoryId('Sides')
    add('Stew')
    store.recipes.create(recipeInput(sides, { title: 'Slaw' }))
    expect(store.recipes.list({ categoryId: sides }).map((summary) => summary.title)).toEqual(['Slaw'])
    expect(store.recipes.list({ categoryId: store.categoryId('Cocktails') })).toEqual([])
  })

  it('returns nothing for a category id that does not exist', () => {
    add('Stew')
    expect(store.recipes.list({ categoryId: parseCategoryId(9999) })).toEqual([])
  })

  it('treats an empty or whitespace query as no filter', () => {
    add('Stew')
    add('Soup')
    expect(titlesFor('')).toEqual(['Soup', 'Stew'])
    expect(titlesFor('   \t ')).toEqual(['Soup', 'Stew'])
    expect(store.recipes.list({ query: '' })).toHaveLength(2)
  })
})

describe('search', () => {
  it('matches the title, any ingredient and the notes, but not instructions, times or yield', () => {
    add('Lemon tart')
    add('Plain', { ingredients: ['1 onion', 'zest of lemon'] })
    add('Cake', { notes: 'Grandma adds lemon curd' })
    add('Other', { instructions: ['lemon is not searched'], totalTime: 'lemon time', yield: 'lemon yield' })
    expect(titlesFor('lemon')).toEqual(['Cake', 'Lemon tart', 'Plain'])
  })

  it('matches in the middle of a word', () => {
    add('Pancakes')
    expect(titlesFor('cak')).toEqual(['Pancakes'])
  })

  it('finds a recipe once even when several ingredients, the title and the notes all match', () => {
    add('Garlic bread', { ingredients: ['garlic', 'more garlic', 'garlic salt'], notes: 'garlic!' })
    expect(titlesFor('garlic')).toEqual(['Garlic bread'])
  })

  it.each([
    ['accented title found by plain query', 'Éclair', 'eclair'],
    ['plain title found by accented query', 'Eclair', 'éclair'],
    ['upper case query for accented title', 'crème brûlée', 'CREME BRULEE'],
    ['accented upper case query for plain title', 'creme brulee', 'CRÈME BRÛLÉE'],
    ['decomposed title found by composed query', 'café au lait', 'café'],
    ['composed title found by decomposed query', 'café au lait', 'café'],
    ['decomposed title found by plain query', 'café au lait', 'cafe'],
  ])('matches %s', (_label, title, query) => {
    add(title)
    expect(titlesFor(query)).toEqual([title])
  })

  it('folds ingredients and notes the same way as titles', () => {
    add('A', { ingredients: ['jalapeño'] })
    add('B', { notes: 'Sauté first' })
    add('C', { ingredients: ['café'] })
    expect(titlesFor('JALAPENO')).toEqual(['A'])
    expect(titlesFor('saute')).toEqual(['B'])
    expect(titlesFor('café')).toEqual(['C'])
  })

  it('does not fold letters that are not accented Latin forms', () => {
    add('Straße')
    add('Ørsted cake')
    expect(titlesFor('strasse')).toEqual([])
    expect(titlesFor('ß')).toEqual(['Straße'])
    expect(titlesFor('orsted')).toEqual([])
    expect(titlesFor('ø')).toEqual(['Ørsted cake'])
  })

  it('matches a literal percent sign and does not treat it as a wildcard', () => {
    add('50% off cake')
    add('500 cake')
    expect(titlesFor('50%')).toEqual(['50% off cake'])
    expect(titlesFor('%')).toEqual(['50% off cake'])
  })

  it('matches a literal underscore and does not treat it as a single-character wildcard', () => {
    add('a_b stew')
    add('axb stew')
    expect(titlesFor('a_b')).toEqual(['a_b stew'])
    expect(titlesFor('_')).toEqual(['a_b stew'])
  })

  it('matches a literal backslash', () => {
    add('a\\b path')
    add('ab path')
    expect(titlesFor('a\\b')).toEqual(['a\\b path'])
    expect(titlesFor('\\')).toEqual(['a\\b path'])
    expect(titlesFor('\\%')).toEqual([])
  })

  it('matches literal wildcards in notes and ingredients', () => {
    add('N', { notes: '100% butter' })
    add('I', { ingredients: ['1_cup'] })
    add('X', { notes: '1000 butter', ingredients: ['1 cup'] })
    expect(titlesFor('100%')).toEqual(['N'])
    expect(titlesFor('1_cup')).toEqual(['I'])
  })

  it('trims the query', () => {
    add('Stew')
    expect(titlesFor('  stew \n')).toEqual(['Stew'])
  })

  it('uses only the first 200 characters of the query', () => {
    add(`${'a'.repeat(200)}b`)
    expect(titlesFor(`${'a'.repeat(200)}zzz`)).toHaveLength(1)
    expect(titlesFor(`   ${'a'.repeat(200)}zzz`)).toHaveLength(1)
  })

  it('does not match when the query is a different recipe word', () => {
    add('Stew')
    expect(titlesFor('soup')).toEqual([])
  })

  it('combines a category filter with a query', () => {
    const sides = store.categoryId('Sides')
    add('Lemon pie')
    store.recipes.create(recipeInput(sides, { title: 'Lemon slaw' }))
    store.recipes.create(recipeInput(sides, { title: 'Plain slaw' }))
    expect(titlesFor('lemon', sides)).toEqual(['Lemon slaw'])
    expect(titlesFor('lemon', mains())).toEqual(['Lemon pie'])
    expect(titlesFor('lemon', store.categoryId('Cocktails'))).toEqual([])
  })

  it('finds a recipe by notes saved on update', () => {
    const id = add('Stew')
    store.recipes.update(id, { ...recipeInput(mains(), { title: 'Stew', notes: 'double the garlic' }), image: { kind: 'keep' } })
    expect(titlesFor('GARLIC')).toEqual(['Stew'])
  })

  it('stops matching an ingredient that an update removed', () => {
    const id = add('Stew', { ingredients: ['saffron'] })
    store.recipes.update(id, { ...recipeInput(mains(), { title: 'Stew', ingredients: ['salt'] }), image: { kind: 'keep' } })
    expect(titlesFor('saffron')).toEqual([])
  })
})

describe('notes', () => {
  it('round trips trimmed notes, keeping inner newlines', () => {
    const created = store.recipes.create(recipeInput(mains(), { notes: 'line one\nline two' }))
    expect(store.recipes.get(created.id).notes).toBe('line one\nline two')
  })

  it('stores empty notes as an empty string', () => {
    expect(store.recipes.create(recipeInput(mains())).notes).toBe('')
  })

  it('updates and clears notes', () => {
    const id = add('Stew', { notes: 'first' })
    const edit = (notes: string) => store.recipes.update(id, { ...recipeInput(mains(), { title: 'Stew', notes }), image: { kind: 'keep' } }).recipe.notes
    expect(edit('second')).toBe('second')
    expect(edit('')).toBe('')
  })

  it('keeps 10000 characters of notes', () => {
    expect(store.recipes.create(recipeInput(mains(), { notes: 'n'.repeat(10000) })).notes).toHaveLength(10000)
  })
})

describe('move', () => {
  const sides = (): ReturnType<TestStore['categoryId']> => store.categoryId('Sides')

  it('moves one recipe and bumps its updated_at only', () => {
    const moved = store.recipes.create(recipeInput(mains(), { title: 'A' }))
    const stays = store.recipes.create(recipeInput(mains(), { title: 'B' }))
    store.recipes.move([moved.id], sides())
    const after = store.recipes.get(moved.id)
    expect(after.categoryId).toBe(sides())
    expect(after.updatedAt > moved.updatedAt).toBe(true)
    expect(after.createdAt).toBe(moved.createdAt)
    expect(store.recipes.get(stays.id)).toEqual(stays)
  })

  it('moves many recipes together and updates the category counts', () => {
    const ids = ['A', 'B', 'C'].map((title) => add(title))
    store.recipes.move(ids, sides())
    expect(store.categories.list().map((category) => category.recipeCount)).toEqual([0, 0, 3, 0, 0, 0])
  })

  it('moves 500 recipes and keeps their rows', () => {
    const ids = Array.from({ length: 500 }, (_, index) => add(`R${index}`, { ingredients: [`i${index}`] }))
    store.recipes.move(ids, sides())
    expect(store.recipes.list({ categoryId: sides() })).toHaveLength(500)
    expect(store.recipes.get(ids[499] ?? parseRecipeId(1)).ingredients).toEqual(['i499'])
  })

  it('accepts the same id twice', () => {
    const id = add('A')
    store.recipes.move([id, id], sides())
    expect(store.recipes.get(id).categoryId).toBe(sides())
  })

  it('moves a recipe into the category it is already in', () => {
    const recipe = store.recipes.create(recipeInput(mains()))
    store.recipes.move([recipe.id], mains())
    expect(store.recipes.get(recipe.id).categoryId).toBe(mains())
  })

  it('moves nothing when one id is missing, and says which', () => {
    const first = store.recipes.create(recipeInput(mains(), { title: 'A' }))
    const last = store.recipes.create(recipeInput(mains(), { title: 'B' }))
    const error = appErrorOf(() => store.recipes.move([first.id, parseRecipeId(9999), last.id], sides()))
    expect(error.code).toBe('RECIPE_NOT_FOUND')
    expect(error.status).toBe(404)
    expect(store.recipes.get(first.id)).toEqual(first)
    expect(store.recipes.get(last.id)).toEqual(last)
  })

  it('moves nothing when the missing id comes first', () => {
    const recipe = store.recipes.create(recipeInput(mains()))
    expect(appErrorOf(() => store.recipes.move([parseRecipeId(9999), recipe.id], sides())).code).toBe('RECIPE_NOT_FOUND')
    expect(store.recipes.get(recipe.id)).toEqual(recipe)
  })

  it('moves nothing when the category does not exist', () => {
    const recipe = store.recipes.create(recipeInput(mains()))
    const error = appErrorOf(() => store.recipes.move([recipe.id], parseCategoryId(9999)))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(store.recipes.get(recipe.id)).toEqual(recipe)
  })

  it('reports the missing category even when a recipe is also missing', () => {
    expect(appErrorOf(() => store.recipes.move([parseRecipeId(9999)], parseCategoryId(9999))).code).toBe('CATEGORY_NOT_FOUND')
  })
})
