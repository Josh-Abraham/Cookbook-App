import { beforeEach, describe, expect, it } from 'vitest'
import { UNUSED_IMAGES } from '../testSupport/imageDoubles'
import { NO_HANDWRITING, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import { parseCategoryId, parseRecipeId } from '../recipes/ids'
import type { RecipeRepository } from '../recipes/repository'
import type { OcrReader } from '../importing/photos/ocrPort'
import { SEEDED_CATEGORY_NAMES, capturingLogger, openTestStore, rawRecipeInput, recipeInput } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import type { Result } from './contract'
import { createHandlers } from './handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { Handlers, ImportDependencies } from './handlers'

let store: TestStore
let logger: CapturingLogger
let handlers: Handlers
let requestCounter: number

const UNUSED_OCR: OcrReader = {
  ...UNUSED_PREPARATION,
  recognizeImage: () => Promise.reject(new Error('ocr not used in these tests')),
  recognizePdfPage: () => Promise.reject(new Error('ocr not used in these tests')),
}

const unusedImporting: ImportDependencies = {
  clipboard: { readText: () => Promise.resolve(''), writeText: () => Promise.resolve() },
  filePicker: {
    pickPdf: () => Promise.reject(new Error('file picker not used in these tests')),
    pickPhotos: () => Promise.reject(new Error('file picker not used in these tests')),
    pickPicture: () => Promise.reject(new Error('file picker not used in these tests')),
  },
  fileReader: { read: () => Promise.reject(new Error('file reader not used in these tests')) },
  pdfExtractor: { extract: () => Promise.reject(new Error('pdf extractor not used in these tests')) },
  ocr: UNUSED_OCR,
  ...NO_HANDWRITING,
  now: () => 0,
}

function handlersOver(recipes: RecipeRepository): Handlers {
  return createHandlers({
    recipes,
    images: UNUSED_IMAGES,
    categories: store.categories,
    importing: unusedImporting,
    importGuard: createSingleFlight(),
    logger,
    newRequestId: () => `req-${++requestCounter}`,
  })
}

beforeEach(() => {
  store = openTestStore()
  logger = capturingLogger()
  requestCounter = 0
  handlers = handlersOver(store.recipes)
})

function failureOf<Value>(result: Result<Value>) {
  if (result.ok) throw new Error('expected a failed result')
  return result.error
}

function valueOf<Value>(result: Result<Value>): Value {
  if (!result.ok) throw new Error(`expected success, got ${result.error.code}`)
  return result.value
}

describe('happy paths', () => {
  it('lists the seeded categories and an empty recipe list on a fresh store', () => {
    expect(valueOf(handlers.categoriesList()).map((category) => category.name)).toEqual([...SEEDED_CATEGORY_NAMES])
    expect(valueOf(handlers.recipesList())).toEqual([])
    expect(logger.entries).toEqual([])
  })

  it('creates, gets, updates, lists and deletes through the boundary', async () => {
    const mains = store.categoryId('Mains')
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains, { title: '  Stew  ' })))
    expect(created.title).toBe('Stew')
    expect(valueOf(handlers.recipesGet(created.id))).toEqual(created)
    const updated = valueOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains, { title: 'Stew 2', ingredients: ['x', 'y'] })))
    expect(updated.ingredients).toEqual(['x', 'y'])
    const { ingredients, instructions, notes, createdAt, ...summary } = updated
    expect(valueOf(handlers.recipesList())).toEqual([summary])
    expect(valueOf(await handlers.recipesDelete(created.id))).toBeNull()
    expect(valueOf(handlers.recipesList())).toEqual([])
    expect(logger.entries).toEqual([])
  })

  it('strips unknown properties from the input', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(store.categoryId('Mains'), { id: 77, createdAt: 'x', evil: true })))
    expect(created.id).not.toBe(77)
    expect(created.createdAt).not.toBe('x')
  })

  it('creates two same-titled recipes with different ids', async () => {
    const mains = store.categoryId('Mains')
    const first = valueOf(await handlers.recipesCreate(rawRecipeInput(mains)))
    const second = valueOf(await handlers.recipesCreate(rawRecipeInput(mains)))
    expect(first.id).not.toBe(second.id)
  })
})

describe('input rejected at the boundary', () => {
  const mains = (): number => store.categoryId('Mains')

  it.each([
    ['empty title', { title: '' }],
    ['whitespace title', { title: '   \t\n' }],
    ['missing title', { title: undefined }],
    ['numeric title', { title: 5 }],
    ['null title', { title: null }],
    ['string category id', { categoryId: '4' }],
    ['zero category id', { categoryId: 0 }],
    ['negative category id', { categoryId: -1 }],
    ['fractional category id', { categoryId: 1.5 }],
    ['missing category', { categoryId: undefined }],
    ['non-string time', { totalTime: 30 }],
    ['non-array ingredients', { ingredients: 'flour' }],
    ['non-string ingredient', { ingredients: [1] }],
    ['whitespace-only ingredient', { ingredients: ['flour', '  '] }],
    ['empty instruction', { instructions: [''] }],
    ['null instructions', { instructions: null }],
    ['missing layout', { layout: undefined }],
    ['unknown layout', { layout: 'carousel' }],
    ['numeric layout', { layout: 3 }],
  ])('create rejects %s with RECIPE_INVALID and its user message', async (_name, overrides) => {
    const result = await handlers.recipesCreate(rawRecipeInput(mains(), overrides))
    const error = failureOf(result)
    expect(error.code).toBe('RECIPE_INVALID')
    expect(error.userMessage).toBeTruthy()
    expect(valueOf(handlers.recipesList())).toEqual([])
  })

  it.each([null, undefined, 'recipe', 42, [], true])('create rejects non-object input %j', async (input) => {
    expect(failureOf(await handlers.recipesCreate(input)).code).toBe('RECIPE_INVALID')
  })

  it('create rejects an unknown category with CATEGORY_NOT_FOUND and its user message', async () => {
    const error = failureOf(await handlers.recipesCreate(rawRecipeInput(999)))
    expect(error.code).toBe('CATEGORY_NOT_FOUND')
    expect(error.userMessage).toBe('That category does not exist. Pick one from the list.')
  })

  it('update with an empty title leaves the stored recipe unchanged', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains())))
    expect(failureOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { title: '' }))).code).toBe('RECIPE_INVALID')
    expect(valueOf(handlers.recipesGet(created.id))).toEqual(created)
  })

  it('update requires a known layout and keeps the stored one when refused', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains(), { layout: 'photo' })))
    expect(failureOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { layout: undefined }))).code).toBe('RECIPE_INVALID')
    expect(failureOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { layout: 'carousel' }))).code).toBe('RECIPE_INVALID')
    expect(valueOf(handlers.recipesGet(created.id)).layout).toBe('photo')
    expect(valueOf(await handlers.recipesUpdate(created.id, rawRecipeInput(mains(), { layout: 'encyclopedia' }))).layout).toBe('encyclopedia')
  })

  it('update with an unknown category leaves the stored recipe unchanged', async () => {
    const created = valueOf(await handlers.recipesCreate(rawRecipeInput(mains())))
    expect(failureOf(await handlers.recipesUpdate(created.id, rawRecipeInput(999, { title: 'Changed' }))).code).toBe('CATEGORY_NOT_FOUND')
    expect(valueOf(handlers.recipesGet(created.id))).toEqual(created)
  })

  it.each([0, -1, 1.5, 'abc', '1', null, undefined, {}, NaN])('get, update and delete reject malformed id %j', async (id) => {
    expect(failureOf(handlers.recipesGet(id)).code).toBe('RECIPE_ID_INVALID')
    expect(failureOf(await handlers.recipesUpdate(id, rawRecipeInput(mains()))).code).toBe('RECIPE_ID_INVALID')
    expect(failureOf(await handlers.recipesDelete(id)).code).toBe('RECIPE_ID_INVALID')
  })

  it('reports RECIPE_NOT_FOUND with a user message for well-formed but missing ids', async () => {
    const error = failureOf(handlers.recipesGet(12345))
    expect(error).toMatchObject({ code: 'RECIPE_NOT_FOUND', userMessage: 'That recipe no longer exists.' })
    expect(failureOf(await handlers.recipesUpdate(12345, rawRecipeInput(mains()))).code).toBe('RECIPE_NOT_FOUND')
    expect(failureOf(await handlers.recipesDelete(12345)).code).toBe('RECIPE_NOT_FOUND')
  })

  it('gives a bad id a user message that is not about titles or categories', async () => {
    for (const error of [failureOf(handlers.recipesGet('abc')), failureOf(await handlers.recipesDelete('abc'))]) {
      expect(error.userMessage).toBeTruthy()
      expect(error.userMessage).not.toMatch(/title|category/i)
    }
  })

  it('keeps the original user message for invalid recipe input', async () => {
    expect(failureOf(await handlers.recipesCreate(rawRecipeInput(mains(), { title: '' }))).userMessage).toBe(
      'The recipe could not be saved. Check that it has a title and a category.',
    )
  })
})

describe('logging', () => {
  it('logs each failed call exactly once, carrying the request id and code', async () => {
    await handlers.recipesCreate(rawRecipeInput(1, { title: '' }))
    expect(logger.entries).toHaveLength(1)
    expect(logger.entries[0]?.fields).toMatchObject({ requestId: 'req-1', code: 'RECIPE_INVALID', operation: 'recipes.create' })
    handlers.recipesGet(31337)
    expect(logger.entries).toHaveLength(2)
    expect(logger.entries[1]?.fields).toMatchObject({ requestId: 'req-2', code: 'RECIPE_NOT_FOUND' })
  })

  it('logs expected failures below error level and bugs at error level', () => {
    handlers.recipesGet(31337)
    expect(logger.entries.map((entry) => entry.level)).toEqual(['warn'])
    store.db.close()
    handlers.recipesList()
    expect(logger.entries.map((entry) => entry.level)).toEqual(['warn', 'error'])
  })

  it('draws a fresh request id per call, including successful ones', () => {
    handlers.recipesList()
    handlers.recipesGet(1)
    expect(logger.entries[0]?.fields['requestId']).toBe('req-2')
  })
})

describe('failures below the boundary', () => {
  it('maps a closed database to DATABASE_FAILURE with a user message and no raw library text', () => {
    store.db.close()
    const error = failureOf(handlers.recipesList())
    expect(error.code).toBe('DATABASE_FAILURE')
    expect(error.userMessage).toBeTruthy()
    expect(error.message).not.toMatch(/sqlite|not open/i)
    expect(logger.entries).toHaveLength(1)
  })

  it('maps an unexpected thrown error to INTERNAL_ERROR, logs it once and does not leak its text', () => {
    const broken: RecipeRepository = {
      ...store.recipes,
      list: () => {
        throw new TypeError('secret internal detail')
      },
    }
    const error = failureOf(handlersOver(broken).recipesList())
    expect(error.code).toBe('INTERNAL_ERROR')
    expect(error.message).not.toContain('secret internal detail')
    expect(logger.entries).toHaveLength(1)
    expect(logger.entries[0]?.level).toBe('error')
  })

  it('maps a non-Error throw to INTERNAL_ERROR', async () => {
    const broken: RecipeRepository = {
      ...store.recipes,
      delete: () => {
        throw 'a string'
      },
    }
    expect(failureOf(await handlersOver(broken).recipesDelete(1)).code).toBe('INTERNAL_ERROR')
  })

  it('passes the parsed branded id and trimmed input to the repository', async () => {
    const received: unknown[] = []
    const spy: RecipeRepository = {
      ...store.recipes,
      update: (id, input) => {
        received.push(id, input)
        return { recipe: store.recipes.create(recipeInput(parseCategoryId(1))), previousImage: null }
      },
    }
    await handlersOver(spy).recipesUpdate(parseRecipeId(5), rawRecipeInput(1, { title: '  T  ' }))
    expect(received[0]).toBe(5)
    expect(received[1]).toMatchObject({ title: 'T' })
  })
})
