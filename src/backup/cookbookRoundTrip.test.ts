import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { categoryNameSchema } from '../recipes/category'
import { RECIPE_LAYOUTS } from '../recipes/recipe'
import { imageFileName } from '../images/imageFiles'
import { PHOTO_JPEG, applyAndReopen, newUserData, openCookbookIn, openTempCookbook, populate, userDataOf } from '../testSupport/cookbookSupport'
import type { TestCookbook } from '../testSupport/cookbookSupport'
import { recipeInput } from '../testSupport/fixtures'
import type { TempDirectory } from '../testSupport/fixtures'
import { liveCookbookPaths } from './cookbookPaths'

let source: TestCookbook
let destinationDirectory: TempDirectory
let destination: TestCookbook

beforeEach(() => {
  source = openTempCookbook()
  destinationDirectory = newUserData()
  destination = openCookbookIn(destinationDirectory)
})
afterEach(() => {
  source.close()
  destination.close()
  source.directory.remove()
  destinationDirectory.remove()
})

async function moveCookbook() {
  const file = join(source.directory.path, 'move.cookbook')
  const exported = await source.export(file)
  const imported = await destination.import(file)
  destination.close()
  return { exported, imported, reopened: await applyAndReopen(userDataOf(destinationDirectory)) }
}

describe('export then import into another install', () => {
  it('reproduces categories with order, recipes with every field, and picture bytes', async () => {
    const { pictureA, pictureB } = populate(source)
    const { exported, imported, reopened } = await moveCookbook()
    try {
      expect(exported).toEqual({ recipes: 4, pictures: 2, missingPictures: 0 })
      expect(imported).toEqual({ recipes: 4, pictures: 2, droppedPictures: 0 })
      expect(reopened.store.categories.list()).toEqual(source.store.categories.list())
      const summaries = source.store.recipes.list()
      expect(reopened.store.recipes.list()).toEqual(summaries)
      for (const summary of summaries) expect(reopened.store.recipes.get(summary.id)).toEqual(source.store.recipes.get(summary.id))
      const folder = liveCookbookPaths(userDataOf(destinationDirectory)).images
      for (const id of [pictureA, pictureB]) {
        const original = readFileSync(join(liveCookbookPaths(source.userData).images, imageFileName(id)))
        expect(Buffer.compare(readFileSync(join(folder, imageFileName(id))), original)).toBe(0)
      }
      expect(readdirSync(folder).sort()).toEqual([imageFileName(pictureA), imageFileName(pictureB)].sort())
    } finally {
      reopened.close()
    }
  })

  it('keeps each section\'s colour and picture and each recipe\'s layout', async () => {
    const picture = source.addPicture(PHOTO_JPEG)
    const jams = source.store.categories.create({ name: categoryNameSchema.parse('Jams'), color: 'apricot', image: picture })
    for (const [index, layout] of RECIPE_LAYOUTS.entries()) {
      source.store.recipes.create(recipeInput(jams.id, { title: `Recipe ${index}`, layout }))
    }
    const { exported, reopened } = await moveCookbook()
    try {
      expect(exported.pictures).toBe(1)
      const section = reopened.store.categories.list().find((category) => category.name === 'Jams')
      expect(section).toMatchObject({ color: 'apricot', image: picture })
      expect(reopened.store.categories.list().map((category) => category.color)).toEqual(source.store.categories.list().map((category) => category.color))
      expect(reopened.store.recipes.list().map((summary) => summary.layout).sort()).toEqual([...RECIPE_LAYOUTS].sort())
      const folder = liveCookbookPaths(userDataOf(destinationDirectory)).images
      expect(Buffer.compare(readFileSync(join(folder, imageFileName(picture))), PHOTO_JPEG)).toBe(0)
    } finally {
      reopened.close()
    }
  })

  it('preserves multi-line notes, empty ingredient lists, quotes and non-ASCII text', async () => {
    populate(source)
    const { reopened } = await moveCookbook()
    try {
      const titles = reopened.store.recipes.list().map((summary) => reopened.store.recipes.get(summary.id))
      expect(titles.find((recipe) => recipe.title === 'Stew')?.notes).toBe('Better the next day.\nSecond line.')
      expect(titles.find((recipe) => recipe.title === 'Tart')?.ingredients).toEqual([])
      expect(titles.some((recipe) => recipe.title === 'Plain toast "quoted" ünïcode')).toBe(true)
      expect(titles.find((recipe) => recipe.title === 'Stew')?.ingredients).toEqual(['beef', 'carrot', 'onion', 'stock'])
    } finally {
      reopened.close()
    }
  })

  it('replaces the destination cookbook entirely rather than merging', async () => {
    destination.store.recipes.create(recipeInput(destination.store.categoryId('Mains'), { title: 'Destination only' }))
    populate(source)
    const { reopened } = await moveCookbook()
    try {
      expect(reopened.store.recipes.list().map((summary) => summary.title)).not.toContain('Destination only')
      expect(reopened.store.recipes.list()).toHaveLength(4)
    } finally {
      reopened.close()
    }
  })

  it('imports an empty cookbook with its customised categories', async () => {
    source.store.categories.create({ name: categoryNameSchema.parse('Snacks'), color: 'stone', image: null })
    source.store.categories.reorder(source.store.categories.list().map((category) => category.id).reverse())
    const { imported, reopened } = await moveCookbook()
    try {
      expect(imported).toEqual({ recipes: 0, pictures: 0, droppedPictures: 0 })
      expect(reopened.store.recipes.list()).toEqual([])
      expect(reopened.store.categories.list()).toEqual(source.store.categories.list())
    } finally {
      reopened.close()
    }
  })

  it('lets the imported cookbook take new recipes and pictures without id clashes', async () => {
    populate(source)
    const { reopened } = await moveCookbook()
    try {
      const created = reopened.store.recipes.create(recipeInput(reopened.store.categoryId('Mains'), { title: 'After import' }))
      expect(reopened.store.recipes.list().map((summary) => summary.id)).toContain(created.id)
      expect(new Set(reopened.store.recipes.list().map((summary) => summary.id)).size).toBe(5)
    } finally {
      reopened.close()
    }
  })

  it('imports a cookbook exported with a missing picture as a recipe without a picture', async () => {
    populate(source)
    source.store.db.prepare("UPDATE recipes SET image_file = '00000000-0000-4000-8000-000000000000.jpg' WHERE title = 'Tart'").run()
    const { exported, reopened } = await moveCookbook()
    try {
      expect(exported.missingPictures).toBe(1)
      expect(reopened.store.recipes.list().find((summary) => summary.title === 'Tart')?.image).toBeNull()
    } finally {
      reopened.close()
    }
  })
})
