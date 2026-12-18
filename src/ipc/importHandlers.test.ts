import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STUB_IMAGES } from '../testSupport/imageDoubles'
import { NO_HANDWRITING, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import type { ImportOutcome } from '../importing/importOutcome'
import { bookmarkletUrl } from '../importing/clipboard/structuredDataSnippet'
import { capturingLogger, countRows, openTestStore } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { deferred, readImportFixture, recipeBlock, recipeBlocksOfHtml, stubClipboard } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import type { Result } from './contract'
import { createHandlers } from './handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { Handlers } from './handlers'

let store: TestStore
let logger: CapturingLogger
let clipboard: ReturnType<typeof stubClipboard>
let clock: number

function buildHandlers(): Handlers {
  return createHandlers({
    recipes: store.recipes,
    images: STUB_IMAGES,
    categories: store.categories,
    importing: {
      clipboard,
      filePicker: {
        pickPdf: () => Promise.reject(new Error('file picker not used in these tests')),
        pickPhotos: () => Promise.reject(new Error('file picker not used in these tests')),
      pickPicture: () => Promise.reject(new Error('file picker not used in these tests')),
      },
      fileReader: { read: () => Promise.reject(new Error('file reader not used in these tests')) },
      pdfExtractor: { extract: () => Promise.reject(new Error('pdf extractor not used in these tests')) },
      ocr: {
        ...UNUSED_PREPARATION,
        recognizeImage: () => Promise.reject(new Error('ocr not used in these tests')),
        recognizePdfPage: () => Promise.reject(new Error('ocr not used in these tests')),
      },
      ...NO_HANDWRITING,
      now: () => {
        clock += 5
        return clock
      },
    },
    importGuard: createSingleFlight(),
    logger,
    newRequestId: () => 'req-1',
  })
}

let handlers: Handlers

beforeEach(() => {
  store = openTestStore()
  logger = capturingLogger()
  clipboard = stubClipboard()
  clock = 0
  handlers = buildHandlers()
})

function pasteRecipe(overrides: Readonly<Record<string, unknown>> = {}): void {
  clipboard.text = JSON.stringify([recipeBlock(overrides)])
}

function valueOf<Value>(result: Result<Value>): Value {
  if (!result.ok) throw new Error(`expected success, got ${result.error.code}`)
  return result.value
}

function errorOf<Value>(result: Result<Value>) {
  if (result.ok) throw new Error('expected a failure')
  return result.error
}

function onlyEntry() {
  expect(logger.entries).toHaveLength(1)
  const [entry] = logger.entries
  if (entry === undefined) throw new Error('no log entry')
  return entry
}

describe('importFromClipboard outcomes', () => {
  it('reports a partial result as a success with what is missing', async () => {
    pasteRecipe({ recipeInstructions: undefined })
    const outcome = valueOf(await handlers.recipesImportFromClipboard())
    expect(outcome).toMatchObject({ kind: 'partial', missing: ['instructions'] })
    expect(onlyEntry().fields).toMatchObject({ outcome: 'partial', missing: ['instructions'] })
    expect(countRows(store.db, 'recipes')).toBe(0)
  })

  it('imports a real page fixture', async () => {
    clipboard.text = JSON.stringify(recipeBlocksOfHtml(readImportFixture('recipetineats.html')))
    expect(valueOf(await handlers.recipesImportFromClipboard()).kind).toBe('complete')
  })

  it('maps a payload without a recipe to IMPORT_NO_RECIPE_FOUND with one warn line carrying stage timings', async () => {
    clipboard.text = JSON.stringify(['{"@type":"Article"}'])
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('IMPORT_NO_RECIPE_FOUND')
    const entry = onlyEntry()
    expect(entry.level).toBe('warn')
    expect(entry.fields).toMatchObject({ source: 'clipboard', code: 'IMPORT_NO_RECIPE_FOUND', status: 422 })
    expect(entry.fields['stages']).toEqual({ parse_clipboard: expect.any(Number), extract: expect.any(Number) })
    expect(entry.fields['duration_ms']).toEqual(expect.any(Number))
  })
})

describe('importFromClipboard (criteria 11, 12)', () => {
  it('imports the Canadian Living payload, writes nothing to the database and logs one clipboard summary', async () => {
    clipboard.text = readImportFixture('clipboard-canadianliving.json')
    const outcome = valueOf(await handlers.recipesImportFromClipboard())
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.ingredients).toHaveLength(16)
    expect(outcome.draft.instructions).toHaveLength(7)
    expect(countRows(store.db, 'recipes')).toBe(0)
    const entry = onlyEntry()
    expect(entry.level).toBe('info')
    expect(entry.fields).toMatchObject({ source: 'clipboard', outcome: 'complete' })
    expect(entry.fields).not.toHaveProperty('target')
    expect(entry.fields['stages']).toEqual({ parse_clipboard: expect.any(Number), extract: expect.any(Number), fetch_image: expect.any(Number), stage_image: expect.any(Number) })
  })

  it.each(['', '{}', '[1,2]', 'x'.repeat(2_000_001)])('rejects bad clipboard text of %j... with IMPORT_CLIPBOARD_INVALID', async (text) => {
    clipboard.text = text
    const error = errorOf(await handlers.recipesImportFromClipboard())
    expect(error.code).toBe('IMPORT_CLIPBOARD_INVALID')
    expect(error.userMessage).toContain('Send to Cookbook')
    const entry = onlyEntry()
    expect(entry.level).toBe('warn')
    expect(entry.fields).toMatchObject({ source: 'clipboard', status: 400 })
    expect(entry.fields['stages']).toEqual({ parse_clipboard: expect.any(Number) })
  })

  it('gives plain text without a recipe IMPORT_TEXT_NO_RECIPE, read as text', async () => {
    clipboard.text = 'hello'
    const error = errorOf(await handlers.recipesImportFromClipboard())
    expect(error.code).toBe('IMPORT_TEXT_NO_RECIPE')
    expect(onlyEntry().fields).toMatchObject({ source: 'text', status: 422 })
  })

  it('reports a valid payload without a recipe as IMPORT_NO_RECIPE_FOUND', async () => {
    clipboard.text = JSON.stringify(['{"@type":"Article"}'])
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('IMPORT_NO_RECIPE_FOUND')
  })

  it('fails cleanly and releases the guard when the clipboard cannot be read', async () => {
    vi.spyOn(clipboard, 'readText').mockRejectedValueOnce(new Error('clipboard locked'))
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('INTERNAL_ERROR')
    expect(logger.entries).toHaveLength(1)
    clipboard.text = readImportFixture('clipboard-canadianliving.json')
    expect(valueOf(await handlers.recipesImportFromClipboard()).kind).toBe('complete')
  })
})

describe('single flight (criterion 7 decision, amendment N)', () => {
  let held: Deferred<string>
  let readText: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    held = deferred<string>()
    readText = vi.spyOn(clipboard, 'readText').mockReturnValueOnce(held.promise)
  })

  it('rejects a second clipboard import with IMPORT_BUSY while one runs', async () => {
    const first = handlers.recipesImportFromClipboard()
    const second = errorOf(await handlers.recipesImportFromClipboard())
    expect(second.code).toBe('IMPORT_BUSY')
    expect(second.userMessage).toMatch(/try again in a few seconds/i)
    expect(readText).toHaveBeenCalledTimes(1)
    held.resolve(JSON.stringify([recipeBlock()]))
    expect(valueOf(await first).kind).toBe('complete')
  })

  it('logs each busy rejection once as a warn with status 409', async () => {
    const first = handlers.recipesImportFromClipboard()
    await handlers.recipesImportFromClipboard()
    expect(logger.entries).toHaveLength(1)
    expect(logger.entries[0]?.level).toBe('warn')
    expect(logger.entries[0]?.fields).toMatchObject({ code: 'IMPORT_BUSY', status: 409 })
    held.resolve(JSON.stringify([recipeBlock()]))
    await first
    expect(logger.entries).toHaveLength(2)
  })

  it('releases the guard after a successful import', async () => {
    const first = handlers.recipesImportFromClipboard()
    held.resolve(JSON.stringify([recipeBlock()]))
    await first
    pasteRecipe()
    expect(valueOf(await handlers.recipesImportFromClipboard()).kind).toBe('complete')
  })

  it('releases the guard after a failed import', async () => {
    const first = handlers.recipesImportFromClipboard()
    held.resolve('{}')
    expect(errorOf(await first).code).toBe('IMPORT_CLIPBOARD_INVALID')
    pasteRecipe()
    expect(valueOf(await handlers.recipesImportFromClipboard()).kind).toBe('complete')
  })

  it('releases the guard after an unexpected crash and after a no-recipe result', async () => {
    const crashed = handlers.recipesImportFromClipboard()
    held.reject(new Error('boom'))
    await crashed
    clipboard.text = JSON.stringify(['{"@type":"Article"}'])
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('IMPORT_NO_RECIPE_FOUND')
    pasteRecipe()
    expect(valueOf(await handlers.recipesImportFromClipboard()).kind).toBe('complete')
  })

  it('does not let the other recipe calls be blocked by a running import', async () => {
    const first = handlers.recipesImportFromClipboard()
    expect(handlers.recipesList().ok).toBe(true)
    expect(handlers.categoriesList().ok).toBe(true)
    held.resolve(JSON.stringify([recipeBlock()]))
    await first
  })
})

describe('bookmarklet handlers', () => {
  it('returns the generated bookmarklet as a Result', () => {
    const value = valueOf(handlers.bookmarkletCode())
    expect(value).toBe(bookmarkletUrl())
    expect(value.startsWith('javascript:')).toBe(true)
  })

  it('copies the bookmarklet to the clipboard', async () => {
    expect(valueOf(await handlers.bookmarkletCopy())).toBeNull()
    expect(clipboard.writes).toEqual([bookmarkletUrl()])
    expect(logger.entries).toEqual([])
  })

  it('reports a clipboard failure as a failed Result and logs it once', async () => {
    vi.spyOn(clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'))
    expect(errorOf(await handlers.bookmarkletCopy()).code).toBe('INTERNAL_ERROR')
    expect(logger.entries).toHaveLength(1)
  })

  it('works while an import is running', async () => {
    const held = deferred<string>()
    vi.spyOn(clipboard, 'readText').mockReturnValueOnce(held.promise)
    const running = handlers.recipesImportFromClipboard()
    expect(handlers.bookmarkletCode().ok).toBe(true)
    expect((await handlers.bookmarkletCopy()).ok).toBe(true)
    held.resolve(JSON.stringify([recipeBlock()]))
    await running
  })
})

describe('outcome typing', () => {
  it('only ever resolves with the two outcome kinds', async () => {
    pasteRecipe()
    const outcome: ImportOutcome = valueOf(await handlers.recipesImportFromClipboard())
    expect(['complete', 'partial']).toContain(outcome.kind)
  })
})
