import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseCategoryId as parseCategoryIdOf, parseRecipeId } from '../ids'
import { AppError } from '../../errors/appError'
import { SEEDED_CATEGORY_NAMES, countRows, numberedRows, openTestStore, recipeInput, summaryOf } from '../../testSupport/fixtures'
import type { TestStore } from '../../testSupport/fixtures'

let store: TestStore

beforeEach(() => {
  store = openTestStore()
})
afterEach(() => {
  store.db.close()
})

function errorCodeOf(action: () => unknown): string {
  try {
    action()
  } catch (error: unknown) {
    if (error instanceof AppError) return error.code
    throw error
  }
  throw new Error('expected the action to throw')
}

describe('categories', () => {
  it('seeds exactly the six categories in order', () => {
    expect(store.categories.list().map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES])
  })
})

describe('empty store', () => {
  it('lists no recipes', () => {
    expect(store.recipes.list()).toEqual([])
  })
})

describe('create', () => {
  it('returns the saved recipe with an id, timestamps and the submitted fields', () => {
    const mains = store.categoryId('Mains')
    const saved = store.recipes.create(
      recipeInput(mains, { title: 'Stew', totalTime: '2 h', yield: '6', ingredients: ['beef', 'carrot'], instructions: ['Brown', 'Simmer'] }),
    )
    expect(saved).toMatchObject({
      title: 'Stew',
      categoryId: mains,
      totalTime: '2 h',
      yield: '6',
      ingredients: ['beef', 'carrot'],
      instructions: ['Brown', 'Simmer'],
    })
    expect(saved.createdAt).toBe(saved.updatedAt)
    expect(store.recipes.get(saved.id)).toEqual(saved)
    expect(store.recipes.list()).toEqual([summaryOf(saved)])
  })

  it('accepts empty ingredient and instruction lists and empty time and yield', () => {
    const saved = store.recipes.create(
      recipeInput(store.categoryId('Sides'), { ingredients: [], instructions: [], totalTime: '', yield: '' }),
    )
    expect(store.recipes.get(saved.id)).toMatchObject({ ingredients: [], instructions: [], totalTime: '', yield: '' })
  })

  it('stores two recipes with the same title under different ids', () => {
    const sides = store.categoryId('Sides')
    const first = store.recipes.create(recipeInput(sides, { title: 'Salad', ingredients: ['a'] }))
    const second = store.recipes.create(recipeInput(sides, { title: 'Salad', ingredients: ['b'] }))
    expect(first.id).not.toBe(second.id)
    expect(store.recipes.get(first.id).ingredients).toEqual(['a'])
    expect(store.recipes.get(second.id).ingredients).toEqual(['b'])
    expect(store.recipes.list()).toHaveLength(2)
  })

  it('rejects an unknown category and stores nothing', () => {
    const unknown = parseCategoryIdOf(999)
    expect(errorCodeOf(() => store.recipes.create(recipeInput(unknown)))).toBe('CATEGORY_NOT_FOUND')
    expect(countRows(store.db, 'recipes')).toBe(0)
  })

  it('keeps unicode, newlines and very long text intact', () => {
    const long = 'x'.repeat(1_000_000)
    const saved = store.recipes.create(
      recipeInput(store.categoryId('Desserts & Baked Goods'), {
        title: 'Crème brûlée 🍮 日本語 مرحبا',
        ingredients: ['½ cup crème', "O'Brien; DROP TABLE recipes;--", long],
        instructions: ['line1\nline2', 'é'],
      }),
    )
    expect(store.recipes.get(saved.id)).toEqual(saved)
    expect(saved.ingredients[2]).toBe(long)
    expect(saved.instructions[0]).toBe('line1\nline2')
  })

  it('does not reuse the id of a deleted recipe', () => {
    const mains = store.categoryId('Mains')
    store.recipes.create(recipeInput(mains, { title: 'A' }))
    const last = store.recipes.create(recipeInput(mains, { title: 'B' }))
    store.recipes.delete(last.id)
    const recreated = store.recipes.create(recipeInput(mains, { title: 'C' }))
    expect(recreated.id).not.toBe(last.id)
  })

  it('keeps many recipes in one category and lists them case-insensitively by title', () => {
    const mains = store.categoryId('Mains')
    for (let index = 0; index < 200; index += 1) store.recipes.create(recipeInput(mains, { title: `Dish ${index}` }))
    store.recipes.create(recipeInput(mains, { title: 'apple' }))
    store.recipes.create(recipeInput(mains, { title: 'Zebra' }))
    const titles = store.recipes.list().map((recipe) => recipe.title)
    expect(titles).toHaveLength(202)
    expect(titles[0]).toBe('apple')
    expect(titles.at(-1)).toBe('Zebra')
  })
})

describe('get', () => {
  it.each([1, 9999])('reports RECIPE_NOT_FOUND for missing id %s', (id) => {
    expect(errorCodeOf(() => store.recipes.get(parseRecipeId(id)))).toBe('RECIPE_NOT_FOUND')
  })
})

describe('update', () => {
  it('changes several ingredient and instruction rows in one save and returns exactly the submitted rows', () => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(
      recipeInput(mains, { ingredients: ['a', 'b', 'c', 'd'], instructions: ['one', 'two', 'three'] }),
    )
    const { recipe: updated } = store.recipes.update(
      original.id,
      recipeInput(mains, { ingredients: ['a2', 'b2', 'c2', 'd2'], instructions: ['one2', 'two2', 'three2'] }),
    )
    expect(updated.ingredients).toEqual(['a2', 'b2', 'c2', 'd2'])
    expect(updated.instructions).toEqual(['one2', 'two2', 'three2'])
    expect(store.recipes.get(original.id)).toEqual(updated)
  })

  it('persists reorder, removal and addition in the submitted order', () => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(recipeInput(mains, { ingredients: ['a', 'b', 'c', 'd'], instructions: ['1', '2', '3'] }))
    const { recipe: updated } = store.recipes.update(
      original.id,
      recipeInput(mains, { ingredients: ['d', 'x', 'a', 'c'], instructions: ['3', '1', 'new'] }),
    )
    expect(updated.ingredients).toEqual(['d', 'x', 'a', 'c'])
    expect(store.recipes.get(original.id).instructions).toEqual(['3', '1', 'new'])
  })

  it('preserves the order of many rows, including past ten', () => {
    const mains = store.categoryId('Mains')
    const ingredients = numberedRows('ingredient', 150)
    const reversed = [...ingredients].reverse()
    const original = store.recipes.create(recipeInput(mains, { ingredients, instructions: numberedRows('step', 25) }))
    expect(store.recipes.get(original.id).ingredients).toEqual(ingredients)
    store.recipes.update(original.id, recipeInput(mains, { ingredients: reversed, instructions: numberedRows('step', 25).reverse() }))
    expect(store.recipes.get(original.id).ingredients).toEqual(reversed)
    expect(store.recipes.get(original.id).instructions[0]).toBe('step 25')
  })

  it('keeps duplicate row texts as separate rows', () => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(recipeInput(mains))
    const { recipe: updated } = store.recipes.update(original.id, recipeInput(mains, { ingredients: ['salt', 'salt', 'salt'] }))
    expect(updated.ingredients).toEqual(['salt', 'salt', 'salt'])
  })

  it('can clear all rows', () => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(recipeInput(mains))
    store.recipes.update(original.id, recipeInput(mains, { ingredients: [], instructions: [] }))
    expect(store.recipes.get(original.id)).toMatchObject({ ingredients: [], instructions: [] })
    expect(countRows(store.db, 'ingredients')).toBe(0)
  })

  it('keeps createdAt, advances updatedAt and keeps the id', () => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(recipeInput(mains))
    const { recipe: updated } = store.recipes.update(original.id, recipeInput(mains, { title: 'Renamed' }))
    expect(updated.id).toBe(original.id)
    expect(updated.createdAt).toBe(original.createdAt)
    expect(updated.updatedAt > original.updatedAt).toBe(true)
  })

  it('moves a recipe to another category', () => {
    const original = store.recipes.create(recipeInput(store.categoryId('Mains')))
    const { recipe: updated } = store.recipes.update(original.id, recipeInput(store.categoryId('Cocktails')))
    expect(updated.categoryId).toBe(store.categoryId('Cocktails'))
  })

  it('does not touch other recipes', () => {
    const mains = store.categoryId('Mains')
    const first = store.recipes.create(recipeInput(mains, { title: 'First' }))
    const second = store.recipes.create(recipeInput(mains, { title: 'Second', ingredients: ['keep me'] }))
    store.recipes.update(first.id, recipeInput(mains, { title: 'First', ingredients: ['changed'] }))
    expect(store.recipes.get(second.id)).toEqual(second)
  })

  it('reports RECIPE_NOT_FOUND for a missing id and creates nothing', () => {
    const mains = store.categoryId('Mains')
    expect(errorCodeOf(() => store.recipes.update(parseRecipeId(42), recipeInput(mains)))).toBe('RECIPE_NOT_FOUND')
    expect(countRows(store.db, 'recipes')).toBe(0)
    expect(countRows(store.db, 'ingredients')).toBe(0)
  })

  it('rejects an unknown category and leaves the previous version intact', () => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(recipeInput(mains))
    expect(errorCodeOf(() => store.recipes.update(original.id, recipeInput(parseCategoryIdOf(999), { title: 'Changed' })))).toBe(
      'CATEGORY_NOT_FOUND',
    )
    expect(store.recipes.get(original.id)).toEqual(original)
  })
})

describe('delete', () => {
  it('removes the recipe and its rows from the database', () => {
    const mains = store.categoryId('Mains')
    const doomed = store.recipes.create(recipeInput(mains, { title: 'Doomed' }))
    const survivor = store.recipes.create(recipeInput(mains, { title: 'Survivor' }))
    store.recipes.delete(doomed.id)
    expect(errorCodeOf(() => store.recipes.get(doomed.id))).toBe('RECIPE_NOT_FOUND')
    expect(store.recipes.list()).toEqual([summaryOf(survivor)])
    expect(countRows(store.db, 'recipes')).toBe(1)
    expect(countRows(store.db, 'ingredients')).toBe(survivor.ingredients.length)
    expect(countRows(store.db, 'instructions')).toBe(survivor.instructions.length)
  })

  it('reports RECIPE_NOT_FOUND when deleting twice', () => {
    const saved = store.recipes.create(recipeInput(store.categoryId('Mains')))
    store.recipes.delete(saved.id)
    expect(errorCodeOf(() => store.recipes.delete(saved.id))).toBe('RECIPE_NOT_FOUND')
  })

  it('allows re-creating the same recipe after deleting it', () => {
    const input = recipeInput(store.categoryId('Mains'))
    const first = store.recipes.create(input)
    store.recipes.delete(first.id)
    const second = store.recipes.create(input)
    expect(store.recipes.list()).toEqual([summaryOf(second)])
  })
})

describe('atomicity', () => {
  const failOnText = (table: 'ingredients' | 'instructions'): void => {
    store.db.exec(
      `CREATE TRIGGER fail_${table} BEFORE INSERT ON ${table} WHEN NEW.text = 'EXPLODE'
       BEGIN SELECT RAISE(ABORT, 'forced failure'); END`,
    )
  }

  it.each(['ingredients', 'instructions'] as const)('create that fails inserting the second %s row leaves nothing behind', (table) => {
    failOnText(table)
    const mains = store.categoryId('Mains')
    const overrides = table === 'ingredients' ? { ingredients: ['ok', 'EXPLODE'] } : { instructions: ['ok', 'EXPLODE'] }
    expect(errorCodeOf(() => store.recipes.create(recipeInput(mains, overrides)))).toBe('DATABASE_FAILURE')
    expect(countRows(store.db, 'recipes')).toBe(0)
    expect(countRows(store.db, 'ingredients')).toBe(0)
    expect(countRows(store.db, 'instructions')).toBe(0)
    expect(store.recipes.create(recipeInput(mains)).title).toBe('Pancakes')
  })

  it.each(['ingredients', 'instructions'] as const)('update that fails inserting the second %s row keeps the previous version', (table) => {
    const mains = store.categoryId('Mains')
    const original = store.recipes.create(recipeInput(mains, { ingredients: ['a', 'b', 'c'], instructions: ['1', '2', '3'] }))
    failOnText(table)
    const overrides =
      table === 'ingredients'
        ? { title: 'Changed', ingredients: ['x', 'EXPLODE'] }
        : { title: 'Changed', ingredients: ['x', 'y'], instructions: ['ok', 'EXPLODE'] }
    expect(errorCodeOf(() => store.recipes.update(original.id, recipeInput(store.categoryId('Cocktails'), overrides)))).toBe(
      'DATABASE_FAILURE',
    )
    expect(store.recipes.get(original.id)).toEqual(original)
    expect(countRows(store.db, 'ingredients')).toBe(3)
    expect(countRows(store.db, 'instructions')).toBe(3)
  })

  it('wraps the raw sqlite error as the cause, not as the thrown error', () => {
    failOnText('instructions')
    try {
      store.recipes.create(recipeInput(store.categoryId('Mains'), { instructions: ['EXPLODE'] }))
      throw new Error('expected failure')
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).cause).toBeInstanceOf(Error)
    }
  })
})

describe('closed database', () => {
  it('surfaces DATABASE_FAILURE from every operation', () => {
    const mains = store.categoryId('Mains')
    const saved = store.recipes.create(recipeInput(mains))
    store.db.close()
    expect(errorCodeOf(() => store.recipes.list())).toBe('DATABASE_FAILURE')
    expect(errorCodeOf(() => store.recipes.get(saved.id))).toBe('DATABASE_FAILURE')
    expect(errorCodeOf(() => store.recipes.create(recipeInput(mains)))).toBe('DATABASE_FAILURE')
    expect(errorCodeOf(() => store.recipes.update(saved.id, recipeInput(mains)))).toBe('DATABASE_FAILURE')
    expect(errorCodeOf(() => store.recipes.delete(saved.id))).toBe('DATABASE_FAILURE')
    expect(errorCodeOf(() => store.categories.list())).toBe('DATABASE_FAILURE')
  })
})
