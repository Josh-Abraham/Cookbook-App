import type * as FsPromises from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanupImages } from './cleanupImages'
import { capturingLogger, openTestStore, recipeInput } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { imageIdNumbered, imageSandbox } from '../testSupport/imageFolderSupport'
import type { ImageSandbox } from '../testSupport/imageFolderSupport'
import { createFsImageStore } from '../images/fsImageStore'

const STUCK = imageIdNumbered(2)

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>()
  return {
    ...actual,
    unlink: (path: string) => (String(path).includes('00000002') ? Promise.reject(Object.assign(new Error('busy'), { code: 'EBUSY' })) : actual.unlink(path)),
  }
})

let sandbox: ImageSandbox
let logger: CapturingLogger
let store: TestStore

beforeEach(() => {
  sandbox = imageSandbox()
  logger = capturingLogger()
  store = openTestStore()
})
afterEach(() => {
  sandbox.directory.remove()
  store.db.close()
})

describe('cleanup when a delete fails', () => {
  it('logs the failure, deletes the other pictures and counts only what was deleted', async () => {
    const [first, third] = [imageIdNumbered(1), imageIdNumbered(3)]
    for (const id of [first, STUCK, third]) sandbox.put('stored', id)
    sandbox.put('staged', imageIdNumbered(4))
    const summary = await createFsImageStore({ folders: sandbox.folders, newId: () => first, logger }).cleanup(new Set())
    expect(summary).toEqual({ stagedCleared: 1, deleted: 2 })
    expect(sandbox.has('stored', STUCK)).toBe(true)
    expect(sandbox.has('stored', first) || sandbox.has('stored', third)).toBe(false)
    expect(logger.entries.filter((entry) => entry.level === 'warn')).toHaveLength(1)
  })

  it('startup cleanup still resolves and keeps the referenced picture', async () => {
    const kept = imageIdNumbered(1)
    store.recipes.create(recipeInput(store.categoryId('Mains'), { image: { kind: 'set', imageId: kept } }))
    sandbox.put('stored', kept)
    sandbox.put('stored', STUCK)
    sandbox.put('stored', imageIdNumbered(3))
    await expect(cleanupImages({ recipes: store.recipes, categories: store.categories, store: createFsImageStore({ folders: sandbox.folders, newId: () => kept, logger }), logger })).resolves.toBeUndefined()
    expect(sandbox.has('stored', kept)).toBe(true)
    expect(sandbox.has('stored', imageIdNumbered(3))).toBe(false)
  })
})
