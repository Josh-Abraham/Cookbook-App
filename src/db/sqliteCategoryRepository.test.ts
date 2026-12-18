import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseCategoryNameInput } from '../domain/category'
import { parseCategoryId } from '../domain/ids'
import type { CategoryId } from '../domain/ids'
import { AppError } from '../errors/appError'
import { SEEDED_CATEGORY_NAMES, openTestStore, recipeInput } from '../testSupport/fixtures'
import type { TestStore } from '../testSupport/fixtures'

let store: TestStore

beforeEach(() => {
  store = openTestStore()
})
afterEach(() => {
  store.db.close()
})

const named = (raw: string) => parseCategoryNameInput({ name: raw }).name

function appErrorOf(action: () => unknown): AppError {
  try {
    action()
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected the action to throw')
}

const namesInOrder = (): string[] => store.categories.list().map((category) => category.name)
const idsInOrder = (): CategoryId[] => store.categories.list().map((category) => category.id)
const positions = (): number[] =>
  store.db.prepare<[], { position: number }>('SELECT position FROM categories ORDER BY id').all().map((row) => row.position)

function deleteAllExcept(keep: CategoryId): void {
  for (const id of idsInOrder()) if (id !== keep) store.categories.delete(id)
}

describe('list', () => {
  it('orders by position and counts recipes per category', () => {
    const mains = store.categoryId('Mains')
    store.recipes.create(recipeInput(mains))
    store.recipes.create(recipeInput(mains, { title: 'Other' }))
    store.categories.reorder([...idsInOrder()].reverse())
    const listed = store.categories.list()
    expect(listed.map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES].reverse())
    expect(listed.map((category) => category.recipeCount)).toEqual([0, 0, 2, 0, 0, 0])
  })
})

describe('create', () => {
  it('trims, returns the category and appends it last', () => {
    const created = store.categories.create(named('  Preserves  '))
    expect(created.name).toBe('Preserves')
    expect(namesInOrder().at(-1)).toBe('Preserves')
    expect(store.categories.list().at(-1)).toMatchObject({ id: created.id, recipeCount: 0 })
  })

  it('appends after the highest position even after the last category was deleted', () => {
    store.categories.delete(store.categoryId('Cocktails'))
    store.categories.create(named('Jams'))
    store.categories.delete(store.categoryId('Sides'))
    const next = store.categories.create(named('Pickles'))
    expect(namesInOrder().slice(-2)).toEqual(['Jams', 'Pickles'])
    expect(store.categories.list().at(-1)?.id).toBe(next.id)
    expect(positions().sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('appends after a gap in positions', () => {
    store.db.prepare('UPDATE categories SET position = position * 10').run()
    const created = store.categories.create(named('Gap'))
    expect(store.categories.list().at(-1)?.id).toBe(created.id)
  })

  it('ignores positions when the table was emptied by deleting down and recreating', () => {
    deleteAllExcept(store.categoryId('Mains'))
    const created = store.categories.create(named('After'))
    expect(namesInOrder()).toEqual(['Mains', 'After'])
    expect(created.name).toBe('After')
  })

  it.each([
    ['same case', 'Sides'],
    ['different case', 'sIdEs'],
    ['upper case', 'SIDES'],
    ['with padding', '  sides  '],
  ])('refuses a name that is taken (%s)', (_label, raw) => {
    const error = appErrorOf(() => store.categories.create(named(raw)))
    expect(error.code).toBe('CATEGORY_NAME_TAKEN')
    expect(error.status).toBe(409)
    expect(error.userMessage).toBe(`There is already a section called ${named(raw)}.`)
  })

  it.each([
    ['Éclairs', 'éclairs'],
    ['Éclairs', 'Eclairs'],
    ['Eclairs', 'ÉCLAIRS'],
    ['Café', 'CAFÉ'],
    ['Crème', 'creme'],
  ])('refuses %j when %j is taken, whatever the accent or case', (existing, attempt) => {
    store.categories.create(named(existing))
    expect(appErrorOf(() => store.categories.create(named(attempt))).code).toBe('CATEGORY_NAME_TAKEN')
  })

  it('refuses a name differing only by collapsed whitespace', () => {
    expect(appErrorOf(() => store.categories.create(named('Soups   &\tSalads'))).code).toBe('CATEGORY_NAME_TAKEN')
  })

  it.each([
    ['Straße', 'Strasse'],
    ['Ørsted', 'Orsted'],
    ['Æble', 'Aeble'],
  ])('does not treat %j and %j as the same name', (first, second) => {
    store.categories.create(named(first))
    expect(store.categories.create(named(second)).name).toBe(second)
  })

  it('does not change anything when refused', () => {
    appErrorOf(() => store.categories.create(named('sides')))
    expect(namesInOrder()).toEqual([...SEEDED_CATEGORY_NAMES])
  })

  it('accepts a 60 character name', () => {
    expect(store.categories.create(named('x'.repeat(60))).name).toHaveLength(60)
  })
})

describe('rename', () => {
  it('renames, returns the category and keeps its position and recipes', () => {
    const mains = store.categoryId('Mains')
    store.recipes.create(recipeInput(mains))
    expect(store.categories.rename(mains, named('  Dinners '))).toEqual({ id: mains, name: 'Dinners' })
    expect(store.categories.list()[3]).toEqual({ id: mains, name: 'Dinners', recipeCount: 1 })
  })

  it('allows changing only the case of its own name', () => {
    const sides = store.categoryId('Sides')
    expect(store.categories.rename(sides, named('SIDES')).name).toBe('SIDES')
    expect(namesInOrder()[2]).toBe('SIDES')
  })

  it('allows changing only the accents of its own name', () => {
    const created = store.categories.create(named('Café'))
    expect(store.categories.rename(created.id, named('Cafe')).name).toBe('Cafe')
  })

  it('allows renaming to exactly its own name', () => {
    const sides = store.categoryId('Sides')
    expect(store.categories.rename(sides, named('Sides')).name).toBe('Sides')
  })

  it.each(['Mains', 'mains', 'MAINS', 'Máins'])('refuses to take the name of another category (%j) and keeps the old name', (attempt) => {
    const sides = store.categoryId('Sides')
    expect(appErrorOf(() => store.categories.rename(sides, named(attempt))).code).toBe('CATEGORY_NAME_TAKEN')
    expect(namesInOrder()[2]).toBe('Sides')
  })

  it('refuses another category name that differs only by accent', () => {
    const created = store.categories.create(named('Éclairs'))
    const sides = store.categoryId('Sides')
    expect(appErrorOf(() => store.categories.rename(sides, named('eclairs'))).code).toBe('CATEGORY_NAME_TAKEN')
    expect(created.name).toBe('Éclairs')
  })

  it('reports CATEGORY_NOT_FOUND for a missing id even when the name is taken', () => {
    const error = appErrorOf(() => store.categories.rename(parseCategoryId(9999), named('Mains')))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(error.status).toBe(404)
  })
})

describe('reorder', () => {
  it('rewrites positions to the given order', () => {
    const reversed = [...idsInOrder()].reverse()
    store.categories.reorder(reversed)
    expect(idsInOrder()).toEqual(reversed)
    expect(positions().sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('accepts the current order unchanged', () => {
    const before = idsInOrder()
    store.categories.reorder(before)
    expect(idsInOrder()).toEqual(before)
  })

  it.each([
    ['a stale list missing one id', (ids: readonly CategoryId[]) => ids.slice(1)],
    ['a list with an unknown extra id', (ids: readonly CategoryId[]) => [...ids, parseCategoryId(9999)]],
    ['a list with an unknown id replacing one', (ids: readonly CategoryId[]) => [parseCategoryId(9999), ...ids.slice(1)]],
    ['a same-length list with a duplicate', (ids: readonly CategoryId[]) => [...ids.slice(0, 5), ids[0] ?? parseCategoryId(1)]],
    ['a list repeating every id twice', (ids: readonly CategoryId[]) => [...ids, ...ids]],
    ['an empty list', () => []],
  ])('refuses %s and changes nothing', (_label, build) => {
    const before = idsInOrder()
    const error = appErrorOf(() => store.categories.reorder(build(before)))
    expect(error.code).toBe('CATEGORY_ORDER_INVALID')
    expect(error.status).toBe(400)
    expect(idsInOrder()).toEqual(before)
  })

  it('refuses a list that was current before a category was deleted', () => {
    const stale = idsInOrder()
    store.categories.delete(store.categoryId('Cocktails'))
    expect(appErrorOf(() => store.categories.reorder(stale)).code).toBe('CATEGORY_ORDER_INVALID')
  })
})

describe('delete', () => {
  it('removes an empty category and compacts the remaining positions', () => {
    store.categories.delete(store.categoryId('Soups & Salads'))
    expect(namesInOrder()).toEqual(['Breakfasts', 'Sides', 'Mains', 'Desserts & Baked Goods', 'Cocktails'])
    expect(store.db.prepare<[], { position: number }>('SELECT position FROM categories ORDER BY position').all().map((row) => row.position)).toEqual([0, 1, 2, 3, 4])
  })

  it('compacts positions that had gaps', () => {
    store.db.prepare('UPDATE categories SET position = position * 10').run()
    store.categories.delete(store.categoryId('Breakfasts'))
    expect(store.db.prepare<[], { position: number }>('SELECT position FROM categories ORDER BY position').all().map((row) => row.position)).toEqual([0, 1, 2, 3, 4])
  })

  it('keeps the user order when compacting after a reorder', () => {
    const reversed = [...idsInOrder()].reverse()
    store.categories.reorder(reversed)
    store.categories.delete(store.categoryId('Sides'))
    expect(namesInOrder()).toEqual(['Cocktails', 'Desserts & Baked Goods', 'Mains', 'Soups & Salads', 'Breakfasts'])
  })

  it('refuses a category with recipes, naming it, and keeps everything', () => {
    const mains = store.categoryId('Mains')
    store.recipes.create(recipeInput(mains))
    const error = appErrorOf(() => store.categories.delete(mains))
    expect(error.code).toBe('CATEGORY_NOT_EMPTY')
    expect(error.status).toBe(409)
    expect(error.userMessage).toBe('Move or delete the recipes in Mains first.')
    expect(namesInOrder()).toEqual([...SEEDED_CATEGORY_NAMES])
  })

  it('allows deleting a category once its recipes were moved out', () => {
    const mains = store.categoryId('Mains')
    const recipe = store.recipes.create(recipeInput(mains))
    store.recipes.move([recipe.id], store.categoryId('Sides'))
    store.categories.delete(mains)
    expect(namesInOrder()).not.toContain('Mains')
  })

  it('reports CATEGORY_NOT_FOUND for a missing id', () => {
    const error = appErrorOf(() => store.categories.delete(parseCategoryId(9999)))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(error.status).toBe(404)
  })

  it('reports CATEGORY_NOT_FOUND before CATEGORY_LAST when only one category remains', () => {
    deleteAllExcept(store.categoryId('Mains'))
    expect(appErrorOf(() => store.categories.delete(parseCategoryId(9999))).code).toBe('CATEGORY_NOT_FOUND')
  })

  it('refuses to delete the only category', () => {
    const mains = store.categoryId('Mains')
    deleteAllExcept(mains)
    const error = appErrorOf(() => store.categories.delete(mains))
    expect(error.code).toBe('CATEGORY_LAST')
    expect(error.status).toBe(409)
    expect(error.userMessage).toBe('A cookbook needs at least one section.')
  })

  it('reports CATEGORY_LAST rather than CATEGORY_NOT_EMPTY when the only category has recipes', () => {
    const mains = store.categoryId('Mains')
    deleteAllExcept(mains)
    store.recipes.create(recipeInput(mains))
    expect(appErrorOf(() => store.categories.delete(mains)).code).toBe('CATEGORY_LAST')
  })

  it('reports CATEGORY_NOT_EMPTY and rolls back compaction when a foreign key still points at the category', () => {
    store.db.exec('CREATE TABLE tag_links (category_id INTEGER NOT NULL REFERENCES categories(id))')
    const sides = store.categoryId('Sides')
    store.db.prepare<[number]>('INSERT INTO tag_links (category_id) VALUES (?)').run(sides)
    store.db.prepare('UPDATE categories SET position = position * 10').run()
    const before = store.db.prepare<[], { id: number; position: number }>('SELECT id, position FROM categories ORDER BY id').all()
    expect(appErrorOf(() => store.categories.delete(sides)).code).toBe('CATEGORY_NOT_EMPTY')
    expect(store.db.prepare<[], { id: number; position: number }>('SELECT id, position FROM categories ORDER BY id').all()).toEqual(before)
  })
})
