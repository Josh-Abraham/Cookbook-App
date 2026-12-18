import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { createFsImageStore } from '../images/fsImageStore'
import { capturingLogger, openTestStore, recipeInput } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { imageIdNumbered, imageSandbox } from '../testSupport/imageFolderSupport'
import type { ImageSandbox } from '../testSupport/imageFolderSupport'
import { cleanupImages } from './cleanupImages'
import type { ImageStore } from '../images/imageStore'

const A = imageIdNumbered(1)
const B = imageIdNumbered(2)

let sandbox: ImageSandbox
let store: TestStore
let logger: CapturingLogger

beforeEach(() => {
  sandbox = imageSandbox()
  store = openTestStore()
  logger = capturingLogger()
})
afterEach(() => {
  sandbox.directory.remove()
  store.db.close()
})

function imageStore(): ImageStore {
  return createFsImageStore({ folders: sandbox.folders, newId: () => A, logger })
}

describe('cleanupImages', () => {
  it('keeps pictures recipes use, deletes the rest and logs the counts at info', async () => {
    store.recipes.create(recipeInput(store.categoryId('Mains'), { image: { kind: 'set', imageId: A } }))
    sandbox.put('stored', A)
    sandbox.put('stored', B)
    sandbox.put('staged', imageIdNumbered(3))
    await cleanupImages({ recipes: store.recipes, categories: store.categories, store: imageStore(), logger })
    expect(sandbox.has('stored', A)).toBe(true)
    expect(sandbox.has('stored', B)).toBe(false)
    expect(sandbox.has('staged', imageIdNumbered(3))).toBe(false)
    expect(logger.entries.filter((entry) => entry.level === 'info')).toEqual([
      { level: 'info', message: 'picture cleanup finished', fields: { stagedCleared: 1, deleted: 1 } },
    ])
  })

  it('keeps a picture only a section uses, and deletes one nothing uses', async () => {
    store.recipes.create(recipeInput(store.categoryId('Mains')))
    store.categories.setPicture(store.categoryId('Sides'), A)
    sandbox.put('stored', A)
    sandbox.put('stored', B)
    await cleanupImages({ recipes: store.recipes, categories: store.categories, store: imageStore(), logger })
    expect(sandbox.has('stored', A)).toBe(true)
    expect(sandbox.has('stored', B)).toBe(false)
  })

  it('with zero recipes deletes nothing, so a damaged or empty database cannot wipe every picture', async () => {
    sandbox.put('stored', A)
    sandbox.put('staged', B)
    await cleanupImages({ recipes: store.recipes, categories: store.categories, store: imageStore(), logger })
    expect(sandbox.has('stored', A)).toBe(true)
    expect(sandbox.has('staged', B)).toBe(false)
  })

  it('a recipe without a picture does not count as a reference to anything', async () => {
    store.recipes.create(recipeInput(store.categoryId('Mains')))
    sandbox.put('stored', A)
    await cleanupImages({ recipes: store.recipes, categories: store.categories, store: imageStore(), logger })
    expect(sandbox.has('stored', A)).toBe(false)
  })

  it('logs a warning and does not throw when the store fails', async () => {
    const failing: ImageStore = { ...imageStore(), cleanup: () => Promise.reject(new AppError(ERRORS.IMAGE_STORAGE_FAILURE)) }
    await expect(cleanupImages({ recipes: store.recipes, categories: store.categories, store: failing, logger })).resolves.toBeUndefined()
    expect(logger.entries.map((entry) => [entry.level, entry.message])).toEqual([['warn', 'picture cleanup failed']])
  })
})
