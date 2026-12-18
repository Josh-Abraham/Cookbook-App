import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseCategoryId, parseRecipeId } from '../ids'
import { parseImageId } from '../../images/imageId'
import { AppError } from '../../errors/appError'
import { openTestStore, recipeInput } from '../../testSupport/fixtures'
import type { TestStore } from '../../testSupport/fixtures'

const FIRST = parseImageId('11111111-1111-4111-8111-111111111111')
const SECOND = parseImageId('22222222-2222-4222-9222-222222222222')

describe('repository pictures', () => {
  let store: TestStore
  beforeEach(() => {
    store = openTestStore()
  })
  afterEach(() => {
    store.db.close()
  })

  const mains = () => store.categoryId('Mains')

  it('stores a picture on create and reads it back from get and list', () => {
    const created = store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    expect(created.image).toBe(FIRST)
    expect(store.recipes.get(created.id).image).toBe(FIRST)
    expect(store.recipes.list()[0]?.image).toBe(FIRST)
  })

  it('stores only the file name in the column', () => {
    store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    const row = store.db.prepare<[], { image_file: string }>('SELECT image_file FROM recipes').get()
    expect(row?.image_file).toBe(`${FIRST}.jpg`)
  })

  it('keep leaves the picture and reports it as the previous one', () => {
    const created = store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    const updated = store.recipes.update(created.id, { ...recipeInput(mains(), { title: 'Renamed' }), image: { kind: 'keep' } })
    expect(updated.recipe.image).toBe(FIRST)
    expect(updated.previousImage).toBe(FIRST)
  })

  it('none removes the picture and returns the old one', () => {
    const created = store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    const updated = store.recipes.update(created.id, { ...recipeInput(mains()), image: { kind: 'none' } })
    expect(updated.recipe.image).toBeNull()
    expect(updated.previousImage).toBe(FIRST)
  })

  it('set replaces the picture and returns the old one', () => {
    const created = store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    const updated = store.recipes.update(created.id, { ...recipeInput(mains()), image: { kind: 'set', imageId: SECOND } })
    expect(updated.recipe.image).toBe(SECOND)
    expect(updated.previousImage).toBe(FIRST)
  })

  it('set on a recipe without a picture returns null as the previous one', () => {
    const created = store.recipes.create(recipeInput(mains()))
    const updated = store.recipes.update(created.id, { ...recipeInput(mains()), image: { kind: 'set', imageId: FIRST } })
    expect(updated.previousImage).toBeNull()
  })

  it('a failed update (unknown category) leaves the old picture in place', () => {
    const created = store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    expect(() =>
      store.recipes.update(created.id, { ...recipeInput(parseCategoryId(999)), image: { kind: 'set', imageId: SECOND } }),
    ).toThrow(AppError)
    expect(store.recipes.get(created.id).image).toBe(FIRST)
  })

  it('updating a recipe that does not exist is RECIPE_NOT_FOUND whatever the picture change', () => {
    for (const image of [{ kind: 'keep' }, { kind: 'none' }, { kind: 'set', imageId: FIRST }] as const) {
      expect(() => store.recipes.update(parseRecipeId(404), { ...recipeInput(mains()), image })).toThrowError(
        expect.objectContaining({ code: 'RECIPE_NOT_FOUND' }),
      )
    }
  })

  it('delete returns the removed picture, or null when there was none', () => {
    const withPicture = store.recipes.create(recipeInput(mains(), { image: { kind: 'set', imageId: FIRST } }))
    const without = store.recipes.create(recipeInput(mains(), { title: 'Plain' }))
    expect(store.recipes.delete(withPicture.id)).toBe(FIRST)
    expect(store.recipes.delete(without.id)).toBeNull()
  })

  it('deleting a missing recipe is RECIPE_NOT_FOUND', () => {
    expect(() => store.recipes.delete(parseRecipeId(404))).toThrowError(expect.objectContaining({ code: 'RECIPE_NOT_FOUND' }))
  })

  it.each(['garbage.png', '../x.jpg', '', '.jpg', 'UPPER.jpg', `${FIRST}.png`, `${FIRST}.jpg.jpg`])('loads a row whose image_file is %j with no picture', (value) => {
    const created = store.recipes.create(recipeInput(mains(), { title: 'Other' }))
    const healthy = store.recipes.create(recipeInput(mains(), { title: 'Healthy', image: { kind: 'set', imageId: FIRST } }))
    store.db.prepare('UPDATE recipes SET image_file = ? WHERE id = ?').run(value, created.id)
    expect(store.recipes.get(created.id).image).toBeNull()
    const listed = store.recipes.list()
    expect(listed.find((recipe) => recipe.id === created.id)?.image).toBeNull()
    expect(listed.find((recipe) => recipe.id === healthy.id)?.image).toBe(FIRST)
  })
})
