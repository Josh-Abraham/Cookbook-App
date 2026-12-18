import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseCategoryId, parseRecipeId } from '../recipes/ids'
import type { RecipeId } from '../recipes/ids'
import type { ImageId } from '../images/imageId'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { ImageFetcher } from '../importing/pictures/imageFetcher'
import { imageFileName } from '../images/imageFiles'
import { createNetImageFetcher } from '../importing/pictures/netImageFetcher'
import { createImageStager } from '../importing/pictures/imageStager'
import type { ImageStager } from '../importing/pictures/imageStager'
import type { ImageStore } from '../images/imageStore'
import { createFsImageStore } from '../images/fsImageStore'
import { capturingLogger, openTestStore, rawRecipeInput, recipeInput } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { imageIdNumbered, imageSandbox } from '../testSupport/imageFolderSupport'
import type { ImageSandbox } from '../testSupport/imageFolderSupport'
import { heicBytes, NO_HANDWRITING, pngHeaderBytes, readImageFixture, readerOfFiles, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import { deferred, recipeBlock, stubClipboard } from '../testSupport/importSupport'
import type { Result } from './contract'
import { createHandlers } from './handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { HandlerDependencies, Handlers } from './handlers'

let sandbox: ImageSandbox
let store: TestStore
let logger: CapturingLogger
let events: string[]
let nextToken: number
let fsStore: ImageStore
let beforePromote: (() => void) | null
let removeFails: boolean
let handlers: Handlers
let fetcher: ImageFetcher
let stager: ImageStager
let pasted: string

function recordingStore(): ImageStore {
  return {
    stage: (bytes) => fsStore.stage(bytes),
    promote: async (token) => {
      events.push('promote')
      beforePromote?.()
      return fsStore.promote(token)
    },
    remove: (id) => {
      events.push('remove')
      return removeFails ? Promise.reject(new AppError(ERRORS.IMAGE_STORAGE_FAILURE)) : fsStore.remove(id)
    },
    cleanup: (referenced) => fsStore.cleanup(referenced),
  }
}

function dependencies(): HandlerDependencies {
  return {
    recipes: {
      list: () => store.recipes.list(),
      search: (query) => store.recipes.search(query),
      get: (id) => store.recipes.get(id),
      create: (input) => (events.push('create'), store.recipes.create(input)),
      update: (id, input) => (events.push('update'), store.recipes.update(id, input)),
      delete: (id) => (events.push('delete'), store.recipes.delete(id)),
      move: (ids, categoryId) => store.recipes.move(ids, categoryId),
    },
    images: { store: recordingStore(), stager, fetcher },
    categories: store.categories,
    importing: {
      clipboard: stubClipboard(pasted),
      filePicker: { pickPdf: () => Promise.resolve(null), pickPhotos: () => Promise.resolve(null), pickPicture: () => Promise.resolve(null) },
      fileReader: { read: () => Promise.reject(new Error('unused')) },
      pdfExtractor: { extract: () => Promise.reject(new Error('unused')) },
      ocr: { ...UNUSED_PREPARATION, recognizeImage: () => Promise.reject(new Error('unused')), recognizePdfPage: () => Promise.reject(new Error('unused')) },
      ...NO_HANDWRITING,
      now: () => 0,
    },
    importGuard: createSingleFlight(),
    logger,
    newRequestId: () => 'req-1',
  }
}

const buildHandlers = (): Handlers => createHandlers(dependencies())

beforeEach(() => {
  sandbox = imageSandbox()
  store = openTestStore()
  logger = capturingLogger()
  events = []
  nextToken = 1
  beforePromote = null
  removeFails = false
  fsStore = createFsImageStore({ folders: sandbox.folders, newId: () => imageIdNumbered(nextToken++), logger })
  fetcher = { fetch: () => Promise.resolve({ ok: true, bytes: new Uint8Array([1]) }) }
  stager = { stage: (bytes) => fsStore.stage(bytes) }
  pasted = JSON.stringify([recipeBlock({ image: 'https://img.example.com/p.jpg?sig=zzz' })])
  handlers = buildHandlers()
})
afterEach(() => {
  sandbox.directory.remove()
  store.db.close()
})

function valueOf<Value>(result: Result<Value>): Value {
  if (!result.ok) throw new Error(`expected success, got ${result.error.code}`)
  return result.value
}

function errorOf<Value>(result: Result<Value>) {
  if (result.ok) throw new Error('expected a failure')
  return result.error
}

const mains = () => store.categoryId('Mains')

async function stagedToken(): Promise<ImageId> {
  return fsStore.stage(new Uint8Array([7, 7]))
}

async function createWithPicture(): Promise<{ id: RecipeId; image: ImageId }> {
  const token = await stagedToken()
  const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { image: { kind: 'staged', token } })))
  events = []
  return { id: created.id, image: token }
}

const update = (id: RecipeId, image: unknown, extra: Readonly<Record<string, unknown>> = {}) =>
  handlers.recipesUpdate(id, rawRecipeInput(mains(), { image, ...extra }))

describe('create with a picture', () => {
  it('promotes the staged file, then saves, and shows the picture as an opaque address', async () => {
    const token = await stagedToken()
    const view = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { image: { kind: 'staged', token } })))
    expect(events).toEqual(['promote', 'create'])
    expect(view.imageUrl).toBe(`cookbook-image://recipe/${token}`)
    expect(sandbox.has('stored', token)).toBe(true)
    expect(sandbox.has('staged', token)).toBe(false)
    expect(Object.keys(view)).not.toContain('image')
  })

  it('does not touch the store when the recipe has no picture', async () => {
    const view = valueOf(await handlers.recipesCreate(rawRecipeInput(mains())))
    expect(view.imageUrl).toBeNull()
    expect(events).toEqual(['create'])
  })

  it('deletes the promoted file when the save fails', async () => {
    const token = await stagedToken()
    const error = errorOf(await handlers.recipesCreate(rawRecipeInput(999, { image: { kind: 'staged', token } })))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(sandbox.has('stored', token)).toBe(false)
    expect(events).toEqual(['promote', 'create', 'remove'])
  })

  it('still reports the save failure when the cleanup delete fails too, with a warning', async () => {
    const token = await stagedToken()
    removeFails = true
    const error = errorOf(await handlers.recipesCreate(rawRecipeInput(999, { image: { kind: 'staged', token } })))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(logger.entries.filter((entry) => entry.level === 'warn' && entry.message === 'promoted picture could not be removed')).toHaveLength(1)
  })

  it('refuses a token that names no staged picture, with the user message, and saves nothing', async () => {
    const error = errorOf(await handlers.recipesCreate(rawRecipeInput(mains(), { image: { kind: 'staged', token: imageIdNumbered(0x777) } })))
    expect(error.code).toBe('RECIPE_IMAGE_INVALID')
    expect(error.userMessage).toBe('That picture is no longer available. Choose it again.')
    expect(store.recipes.list()).toEqual([])
    expect(events).toEqual(['promote'])
  })

  it.each(['../secret', 'not-a-uuid', '', 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA', '11111111-1111-1111-8111-111111111111', 'staged/x'])('refuses the malformed token %j as RECIPE_IMAGE_INVALID before the store is asked', async (token) => {
    const error = errorOf(await handlers.recipesCreate(rawRecipeInput(mains(), { image: { kind: 'staged', token } })))
    expect(error.code).toBe('RECIPE_IMAGE_INVALID')
    expect(events).toEqual([])
  })

  it('refuses a token that is already promoted and leaves that stored picture alone', async () => {
    const { image } = await createWithPicture()
    const error = errorOf(await handlers.recipesCreate(rawRecipeInput(mains(), { title: 'Copy', image: { kind: 'staged', token: image } })))
    expect(error.code).toBe('RECIPE_IMAGE_INVALID')
    expect(sandbox.has('stored', image)).toBe(true)
    expect(store.recipes.list()).toHaveLength(1)
  })

  it('two saves racing for one staged token: one wins, the other is refused, and the picture survives', async () => {
    const token = await stagedToken()
    const results = await Promise.all([
      handlers.recipesCreate(rawRecipeInput(mains(), { title: 'A', image: { kind: 'staged', token } })),
      handlers.recipesCreate(rawRecipeInput(mains(), { title: 'B', image: { kind: 'staged', token } })),
    ])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.flatMap((result) => (result.ok ? [] : [result.error.code]))).toEqual(['RECIPE_IMAGE_INVALID'])
    expect(sandbox.has('stored', token)).toBe(true)
  })

  it('refuses a keep, which only an update may send', async () => {
    expect(errorOf(await handlers.recipesCreate(rawRecipeInput(mains(), { image: { kind: 'keep' } }))).code).toBe('RECIPE_INVALID')
  })

  it('reports a disk failure while promoting as IMAGE_STORAGE_FAILURE and saves nothing', async () => {
    const token = await stagedToken()
    const failing: ImageStore = { ...fsStore, promote: () => Promise.reject(new AppError(ERRORS.IMAGE_STORAGE_FAILURE)) }
    const broken = createHandlers({ ...dependencies(), images: { store: failing, stager, fetcher } })
    const error = errorOf(await broken.recipesCreate(rawRecipeInput(mains(), { image: { kind: 'staged', token } })))
    expect(error.code).toBe('IMAGE_STORAGE_FAILURE')
    expect(error.userMessage).toBe('The picture could not be saved. Check that the disk has free space.')
    expect(store.recipes.list()).toEqual([])
  })
})

describe('update pictures', () => {
  it('keep changes nothing on disk', async () => {
    const { id, image } = await createWithPicture()
    expect(valueOf(await update(id, { kind: 'keep' }, { title: 'Renamed' })).imageUrl).toBe(`cookbook-image://recipe/${image}`)
    expect(sandbox.has('stored', image)).toBe(true)
    expect(events).toEqual(['update'])
  })

  it('none removes the picture and deletes the file after the commit', async () => {
    const { id, image } = await createWithPicture()
    expect(valueOf(await update(id, { kind: 'none' })).imageUrl).toBeNull()
    expect(events).toEqual(['update', 'remove'])
    expect(sandbox.has('stored', image)).toBe(false)
  })

  it('a new staged picture is promoted before the save and the old file is deleted after it', async () => {
    const { id, image } = await createWithPicture()
    const replacement = await stagedToken()
    const view = valueOf(await update(id, { kind: 'staged', token: replacement }))
    expect(events).toEqual(['promote', 'update', 'remove'])
    expect(view.imageUrl).toBe(`cookbook-image://recipe/${replacement}`)
    expect(sandbox.has('stored', replacement)).toBe(true)
    expect(sandbox.has('stored', image)).toBe(false)
  })

  it('adding a first picture deletes nothing', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains())))
    events = []
    valueOf(await update(created.id, { kind: 'staged', token: await stagedToken() }))
    expect(events).toEqual(['promote', 'update'])
  })

  it('a failed save keeps the old picture and deletes the newly promoted file', async () => {
    const { id, image } = await createWithPicture()
    const replacement = await stagedToken()
    const error = errorOf(await handlers.recipesUpdate(id, rawRecipeInput(999, { image: { kind: 'staged', token: replacement } })))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(sandbox.has('stored', image)).toBe(true)
    expect(sandbox.has('stored', replacement)).toBe(false)
    expect(valueOf(handlers.recipesGet(id)).imageUrl).toBe(`cookbook-image://recipe/${image}`)
  })

  it('deletes the promoted file when the recipe was deleted meanwhile (RECIPE_NOT_FOUND)', async () => {
    const { id } = await createWithPicture()
    const replacement = await stagedToken()
    beforePromote = () => void store.recipes.delete(id)
    const error = errorOf(await update(id, { kind: 'staged', token: replacement }))
    expect(error.code).toBe('RECIPE_NOT_FOUND')
    expect(sandbox.has('stored', replacement)).toBe(false)
  })

  it('deletes exactly the picture the transaction replaced, even if another save changed it after the handler began', async () => {
    const { id, image: original } = await createWithPicture()
    const interloper = await stagedToken()
    const replacement = await stagedToken()
    beforePromote = () => {
      beforePromote = null
      sandbox.put('stored', interloper)
      store.recipes.update(id, { ...rawRecipeInputAsEdit(), image: { kind: 'set', imageId: interloper } })
    }
    valueOf(await update(id, { kind: 'staged', token: replacement }))
    expect(sandbox.has('stored', interloper)).toBe(false)
    expect(sandbox.has('stored', replacement)).toBe(true)
    expect(sandbox.has('stored', original)).toBe(true)
  })

  it('a failed delete of the old file only warns and the update still succeeds', async () => {
    const { id } = await createWithPicture()
    removeFails = true
    valueOf(await update(id, { kind: 'none' }))
    expect(logger.entries.filter((entry) => entry.level === 'warn')).toEqual([
      { level: 'warn', message: 'replaced picture could not be deleted', fields: expect.objectContaining({ requestId: 'req-1' }) },
    ])
    expect(logger.entries.some((entry) => entry.level === 'error')).toBe(false)
  })

  it('a token that is already this recipe\'s own picture counts as keep and nothing is deleted', async () => {
    const { id, image } = await createWithPicture()
    const view = valueOf(await update(id, { kind: 'staged', token: image }, { title: 'Again' }))
    expect(view.title).toBe('Again')
    expect(view.imageUrl).toBe(`cookbook-image://recipe/${image}`)
    expect(sandbox.has('stored', image)).toBe(true)
    expect(events).not.toContain('remove')
  })

  it('a token that is already another recipe\'s picture is refused and both pictures survive', async () => {
    const first = await createWithPicture()
    const secondToken = await stagedToken()
    const second = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { title: 'Other', image: { kind: 'staged', token: secondToken } })))
    const error = errorOf(await update(second.id, { kind: 'staged', token: first.image }))
    expect(error.code).toBe('RECIPE_IMAGE_INVALID')
    expect(sandbox.has('stored', first.image)).toBe(true)
    expect(sandbox.has('stored', secondToken)).toBe(true)
    expect(valueOf(handlers.recipesGet(second.id)).imageUrl).toBe(`cookbook-image://recipe/${secondToken}`)
  })

  it('a token that names nothing is refused and the current picture stays', async () => {
    const { id, image } = await createWithPicture()
    expect(errorOf(await update(id, { kind: 'staged', token: imageIdNumbered(0x777) })).code).toBe('RECIPE_IMAGE_INVALID')
    expect(sandbox.has('stored', image)).toBe(true)
  })

  it('a token that is already stored on a recipe without a picture is refused', async () => {
    const holder = await createWithPicture()
    const bare = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { title: 'Bare' })))
    expect(errorOf(await update(bare.id, { kind: 'staged', token: holder.image })).code).toBe('RECIPE_IMAGE_INVALID')
  })

  it('refuses a malformed token as RECIPE_IMAGE_INVALID', async () => {
    const { id } = await createWithPicture()
    expect(errorOf(await update(id, { kind: 'staged', token: '../x' })).code).toBe('RECIPE_IMAGE_INVALID')
  })
})

function rawRecipeInputAsEdit() {
  return { title: 'Raced', categoryId: store.categoryId('Mains'), layout: 'sidebar' as const, totalTime: '', yield: '', ingredients: ['a'], instructions: ['b'], notes: '' }
}

describe('section pictures', () => {
  const newSection = (name: string, image: unknown) => ({ name, color: 'sage', image })
  const sectionNamed = (name: string) => valueOf(handlers.categoriesList()).find((category) => category.name === name)

  async function sectionWithPicture(name = 'Jams'): Promise<{ id: number; image: ImageId }> {
    const token = await stagedToken()
    const created = valueOf(await handlers.categoriesCreate(newSection(name, { kind: 'staged', token })))
    events = []
    return { id: created.id, image: token }
  }

  it('create promotes the staged picture and shows it as an opaque address', async () => {
    const token = await stagedToken()
    const view = valueOf(await handlers.categoriesCreate(newSection('Jams', { kind: 'staged', token })))
    expect(view.imageUrl).toBe(`cookbook-image://recipe/${token}`)
    expect(sandbox.has('stored', token)).toBe(true)
    expect(sandbox.has('staged', token)).toBe(false)
    expect(sectionNamed('Jams')?.imageUrl).toBe(view.imageUrl)
  })

  it('create with a taken name deletes the promoted file and adds nothing', async () => {
    const token = await stagedToken()
    expect(errorOf(await handlers.categoriesCreate(newSection('sides', { kind: 'staged', token }))).code).toBe('CATEGORY_NAME_TAKEN')
    expect(sandbox.has('stored', token)).toBe(false)
    expect(valueOf(handlers.categoriesList())).toHaveLength(7)
  })

  it.each([imageIdNumbered(0x777), '../x'])('create refuses the token %j as RECIPE_IMAGE_INVALID and adds nothing', async (token) => {
    expect(errorOf(await handlers.categoriesCreate(newSection('Jams', { kind: 'staged', token }))).code).toBe('RECIPE_IMAGE_INVALID')
    expect(valueOf(handlers.categoriesList())).toHaveLength(7)
  })

  it('create refuses a token that is already a recipe\'s picture and leaves that file alone', async () => {
    const { image } = await createWithPicture()
    expect(errorOf(await handlers.categoriesCreate(newSection('Jams', { kind: 'staged', token: image }))).code).toBe('RECIPE_IMAGE_INVALID')
    expect(sandbox.has('stored', image)).toBe(true)
  })

  it('setPicture adds a first picture and deletes nothing', async () => {
    const sides = store.categoryId('Sides')
    const token = await stagedToken()
    const view = valueOf(await handlers.categoriesSetPicture(sides, { kind: 'staged', token }))
    expect(view.imageUrl).toBe(`cookbook-image://recipe/${token}`)
    expect(events).toEqual(['promote'])
  })

  it('setPicture replaces the picture and deletes the old file after the save', async () => {
    const { id, image } = await sectionWithPicture()
    const replacement = await stagedToken()
    const view = valueOf(await handlers.categoriesSetPicture(id, { kind: 'staged', token: replacement }))
    expect(events).toEqual(['promote', 'remove'])
    expect(view.imageUrl).toBe(`cookbook-image://recipe/${replacement}`)
    expect(sandbox.has('stored', replacement)).toBe(true)
    expect(sandbox.has('stored', image)).toBe(false)
  })

  it('setPicture with none removes the picture and deletes its file', async () => {
    const { id, image } = await sectionWithPicture()
    expect(valueOf(await handlers.categoriesSetPicture(id, { kind: 'none' })).imageUrl).toBeNull()
    expect(sandbox.has('stored', image)).toBe(false)
  })

  it('setPicture with none on a section without a picture deletes nothing', async () => {
    valueOf(await handlers.categoriesSetPicture(store.categoryId('Sides'), { kind: 'none' }))
    expect(events).toEqual([])
  })

  it('setPicture with its own current token counts as keep and nothing is deleted', async () => {
    const { id, image } = await sectionWithPicture()
    expect(valueOf(await handlers.categoriesSetPicture(id, { kind: 'staged', token: image })).imageUrl).toBe(`cookbook-image://recipe/${image}`)
    expect(sandbox.has('stored', image)).toBe(true)
    expect(events).not.toContain('remove')
  })

  it('setPicture refuses another section\'s picture and both survive', async () => {
    const first = await sectionWithPicture('Jams')
    const second = await sectionWithPicture('Pickles')
    expect(errorOf(await handlers.categoriesSetPicture(second.id, { kind: 'staged', token: first.image })).code).toBe('RECIPE_IMAGE_INVALID')
    expect(sandbox.has('stored', first.image)).toBe(true)
    expect(sandbox.has('stored', second.image)).toBe(true)
  })

  it('setPicture on a missing section deletes the newly promoted file', async () => {
    const token = await stagedToken()
    expect(errorOf(await handlers.categoriesSetPicture(9999, { kind: 'staged', token })).code).toBe('CATEGORY_NOT_FOUND')
    expect(sandbox.has('stored', token)).toBe(false)
  })

  it.each([['keep', { kind: 'keep' }], ['unknown kind', { kind: 'gif' }], ['null', null], ['no token', { kind: 'staged' }]])('setPicture rejects %s and changes nothing', async (_label, image) => {
    const { id, image: current } = await sectionWithPicture()
    expect(errorOf(await handlers.categoriesSetPicture(id, image)).code).toBe('RECIPE_IMAGE_INVALID')
    expect(sandbox.has('stored', current)).toBe(true)
  })

  it('setPicture rejects a malformed id', async () => {
    expect(errorOf(await handlers.categoriesSetPicture('1', { kind: 'none' })).code).toBe('CATEGORY_ID_INVALID')
  })

  it('a failed delete of the old file only warns', async () => {
    const { id } = await sectionWithPicture()
    removeFails = true
    valueOf(await handlers.categoriesSetPicture(id, { kind: 'none' }))
    expect(logger.entries.filter((entry) => entry.level === 'warn')).toHaveLength(1)
  })

  it('deleting a section deletes its picture file; one without a picture removes nothing', async () => {
    const { id, image } = await sectionWithPicture()
    valueOf(await handlers.categoriesDelete(id))
    expect(sandbox.has('stored', image)).toBe(false)
    events = []
    valueOf(await handlers.categoriesDelete(store.categoryId('Cocktails')))
    expect(events).toEqual([])
  })

  it('a section that cannot be deleted keeps its picture file', async () => {
    const { id, image } = await sectionWithPicture()
    store.recipes.create(recipeInput(parseCategoryId(id)))
    expect(errorOf(await handlers.categoriesDelete(id)).code).toBe('CATEGORY_NOT_EMPTY')
    expect(sandbox.has('stored', image)).toBe(true)
  })
})

describe('delete', () => {
  it('deletes the file after the row is gone', async () => {
    const { id, image } = await createWithPicture()
    expect(valueOf(await handlers.recipesDelete(id))).toBeNull()
    expect(events).toEqual(['delete', 'remove'])
    expect(sandbox.has('stored', image)).toBe(false)
  })

  it('removes nothing for a recipe without a picture', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains())))
    events = []
    valueOf(await handlers.recipesDelete(created.id))
    expect(events).toEqual(['delete'])
  })

  it('a failed file delete only warns and the recipe is still deleted', async () => {
    const { id } = await createWithPicture()
    removeFails = true
    expect(valueOf(await handlers.recipesDelete(id))).toBeNull()
    expect(store.recipes.list()).toEqual([])
    expect(logger.entries.map((entry) => entry.level)).toEqual(['warn'])
  })

  it('deleting a missing recipe is RECIPE_NOT_FOUND and removes no file', async () => {
    const { image } = await createWithPicture()
    expect(errorOf(await handlers.recipesDelete(parseRecipeId(9999))).code).toBe('RECIPE_NOT_FOUND')
    expect(sandbox.has('stored', image)).toBe(true)
    expect(events).toEqual(['delete'])
  })
})

describe('logs', () => {
  it('never contain paths or file names', async () => {
    const { id } = await createWithPicture()
    removeFails = true
    await update(id, { kind: 'none' })
    await handlers.recipesCreate(rawRecipeInput(999, { image: { kind: 'staged', token: await stagedToken() } }))
    await handlers.recipesDelete(id)
    const text = JSON.stringify(logger.entries)
    expect(text).not.toContain(sandbox.directory.path)
    expect(text).not.toContain('.jpg')
  })
})

describe('stageFromFile', () => {
  const picked = { path: '/pictures/a.png' }

  function stagingHandlers(files: Readonly<Record<string, Uint8Array>>, pick: () => Promise<{ path: string } | null>, reencode = (bytes: Uint8Array) => Promise.resolve(bytes)) {
    const reads = readerOfFiles(files)
    const subject = createHandlers({
      ...dependencies(),
      images: { store: fsStore, stager: createImageStager({ reencoder: { reencode }, store: fsStore }), fetcher },
      importing: { ...dependencies().importing, filePicker: { pickPdf: () => Promise.resolve(null), pickPhotos: () => Promise.resolve(null), pickPicture: pick }, fileReader: reads },
    })
    return { subject, reads }
  }

  it('answers cancelled when the dialog is cancelled', async () => {
    const { subject } = stagingHandlers({}, () => Promise.resolve(null))
    expect(valueOf(await subject.imagesStageFromFile())).toEqual({ kind: 'cancelled' })
  })

  it('stages the re-encoded bytes and returns the token with its staged address', async () => {
    const { subject, reads } = stagingHandlers({ [picked.path]: readImageFixture('clean.png') }, () => Promise.resolve(picked), () => Promise.resolve(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])))
    const value = valueOf(await subject.imagesStageFromFile())
    if (value.kind !== 'staged') throw new Error('expected staged')
    expect(value.imageUrl).toBe(`cookbook-image://staged/${value.token}`)
    expect(sandbox.has('staged', value.token)).toBe(true)
    expect(reads.reads[0]?.maxBytes).toBe(25 * 1024 * 1024)
  })

  it('does not stage what the reencoder would have been given: a HEIC photo, a TIFF, garbage, or a header over 50 megapixels', async () => {
    const tiff = Uint8Array.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0, 0, 0, 0, 0])
    for (const bytes of [heicBytes('heic'), tiff, new Uint8Array([1, 2, 3]), pngHeaderBytes(10_000, 10_000)]) {
      let reencoded = false
      const { subject } = stagingHandlers({ [picked.path]: bytes }, () => Promise.resolve(picked), (input) => ((reencoded = true), Promise.resolve(input)))
      expect(errorOf(await subject.imagesStageFromFile()).code).toBe('IMPORT_IMAGE_UNREADABLE')
      expect(reencoded).toBe(false)
    }
  })

  it('reports an unreadable file as IMPORT_IMAGE_UNREADABLE', async () => {
    const { subject } = stagingHandlers({}, () => Promise.resolve(picked))
    expect(errorOf(await subject.imagesStageFromFile()).code).toBe('IMPORT_IMAGE_UNREADABLE')
  })

  it('works while an import is running, because it is outside the single-flight guard', async () => {
    const gate = deferred<string>()
    const { subject } = stagingHandlers({ [picked.path]: readImageFixture('clean.png') }, () => Promise.resolve(picked))
    const busy = createHandlers({ ...dependencies(), importing: { ...dependencies().importing, clipboard: { ...stubClipboard(), readText: () => gate.promise } } })
    const running = busy.recipesImportFromClipboard()
    expect(valueOf(await subject.imagesStageFromFile()).kind).toBe('staged')
    gate.resolve(JSON.stringify([recipeBlock()]))
    await running
  })
})

describe('import pictures', () => {
  it('adds the staged picture to the draft for a Send to Cookbook import and logs the two stages with the picture address as origin and path only', async () => {
    const outcome = valueOf(await handlers.recipesImportFromClipboard())
    if (outcome.draft.image === undefined || outcome.draft.image === null) throw new Error('expected a picture')
    expect(outcome.draft.image.imageUrl).toBe(`cookbook-image://staged/${outcome.draft.image.token}`)
    expect(outcome).not.toHaveProperty('draft.imageSkipped')
    expect(sandbox.has('staged', outcome.draft.image.token)).toBe(true)
    const info = logger.entries.find((entry) => entry.message === 'import finished')
    expect(info?.fields).toMatchObject({ stages: { fetch_image: expect.any(Number), stage_image: expect.any(Number) } })
  })

  it('downloads the picture through the import session fetcher, stages its bytes and clears the session', async () => {
    const requested: string[] = []
    let cleared = 0
    fetcher = createNetImageFetcher({
      fetch: (url) => (requested.push(url), Promise.resolve(new Response(new Uint8Array([4, 5, 6]), { status: 200 }))),
      clearSession: () => (cleared += 1, Promise.resolve()),
      logger,
      deadlineMs: 1_000,
      maxBytes: 100,
      maxRedirects: 5,
    })
    const outcome = valueOf(await buildHandlers().recipesImportFromClipboard())
    if (outcome.draft.image === undefined || outcome.draft.image === null) throw new Error('expected a picture')
    expect(requested).toEqual(['https://img.example.com/p.jpg?sig=zzz'])
    expect([...readFileSync(join(sandbox.folders.staged, imageFileName(outcome.draft.image.token)))]).toEqual([4, 5, 6])
    expect(cleared).toBe(1)
  })

  it('never fails the import because of the picture: it sets imageSkipped, keeps the draft and warns without the query', async () => {
    fetcher = { fetch: () => Promise.resolve({ ok: false, failure: 'timeout' }) }
    const outcome = valueOf(await buildHandlers().recipesImportFromClipboard())
    expect(outcome).toMatchObject({ kind: 'complete', draft: { title: 'Test Soup', image: null, imageSkipped: true } })
    const warning = logger.entries.find((entry) => entry.message === 'import picture skipped')
    expect(warning?.level).toBe('warn')
    expect(warning?.fields['target']).toBe('https://img.example.com/p.jpg')
    expect(JSON.stringify(logger.entries)).not.toContain('sig=zzz')
  })

  it('does not fail when staging throws something unexpected', async () => {
    stager = { stage: () => Promise.reject(new Error('disk exploded')) }
    const outcome = valueOf(await buildHandlers().recipesImportFromClipboard())
    expect(outcome.draft).toMatchObject({ image: null, imageSkipped: true })
  })

  it('does not try a picture when the payload names none, so there is no imageSkipped', async () => {
    pasted = JSON.stringify([recipeBlock()])
    const outcome = valueOf(await buildHandlers().recipesImportFromClipboard())
    expect(outcome.draft).not.toHaveProperty('imageSkipped')
    expect(logger.entries.some((entry) => entry.level === 'warn')).toBe(false)
  })
})
