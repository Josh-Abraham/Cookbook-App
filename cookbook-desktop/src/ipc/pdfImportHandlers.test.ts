import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STUB_IMAGES } from '../testSupport/imageDoubles'
import { NO_HANDWRITING, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { FilePicker, PickedFile } from '../importing/files/filePicker'
import type { FileReader, FileReadResult } from '../importing/files/fileReader'
import type { OcrReader, RecognizedItem } from '../importing/photos/ocrPort'
import type { PdfPage } from '../importing/pdf/pdfPage'
import type { PdfTextExtractor } from '../importing/pdf/pdfTextExtractor'
import { capturingLogger, countRows, openTestStore } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { deferred, readImportFixture, stubClipboard } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import { pageOfLines, pdfHeaderBytes, RECIPE_LINES, readTextFixture } from '../testSupport/pdfSupport'
import type { FileImportResult, Result } from './contract'
import { createHandlers } from './handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { Handlers } from './handlers'

const SECRET_PATH = '/Users/someone/Documents/Secret Family Recipes/grandma-pie.pdf'

let store: TestStore
let logger: CapturingLogger
let clipboard: ReturnType<typeof stubClipboard>
let clock: number
let pickResult: () => Promise<PickedFile | null>
let readResult: (file: PickedFile) => Promise<FileReadResult>
let extractResult: (bytes: Uint8Array) => Promise<ReadonlyArray<PdfPage>>
let pickCalls: number
let readCalls: PickedFile[]
let extractCalls: number
let ocrResult: (pageNumber: number) => Promise<RecognizedItem>
let ocrCalls: number[]
let handlers: Handlers

const filePicker: FilePicker = {
  pickPdf: () => {
    pickCalls += 1
    return pickResult()
  },
  pickPhotos: () => Promise.reject(new Error('photos are not picked in these tests')),
  pickPicture: () => Promise.reject(new Error('pictures are not picked in these tests')),
}
const fileReader: FileReader = {
  read: (file) => {
    readCalls.push(file)
    return readResult(file)
  },
}
const ocr: OcrReader = {
  ...UNUSED_PREPARATION,
  recognizeImage: () => Promise.reject(new Error('images are not read in these tests')),
  recognizePdfPage: (_bytes, pageNumber) => {
    ocrCalls.push(pageNumber)
    return ocrResult(pageNumber)
  },
}
const pdfExtractor: PdfTextExtractor = {
  extract: (bytes) => {
    extractCalls += 1
    return extractResult(bytes)
  },
}

beforeEach(() => {
  store = openTestStore()
  logger = capturingLogger()
  clipboard = stubClipboard()
  clock = 0
  pickCalls = 0
  readCalls = []
  extractCalls = 0
  ocrCalls = []
  ocrResult = () => Promise.resolve({ text: '', confidence: 0, passes: 3, prepareMs: 0, ocrMs: 0 })
  pickResult = () => Promise.resolve({ path: SECRET_PATH })
  readResult = () => Promise.resolve({ ok: true, bytes: pdfHeaderBytes() })
  extractResult = () => Promise.resolve([pageOfLines(RECIPE_LINES)])
  handlers = createHandlers({
    recipes: store.recipes,
    images: STUB_IMAGES,
    categories: store.categories,
    importing: {
      clipboard,
      filePicker,
      fileReader,
      pdfExtractor,
      ocr,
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
})

function valueOf<Value>(result: Result<Value>): Value {
  if (!result.ok) throw new Error(`expected success, got ${result.error.code}`)
  return result.value
}

function errorOf<Value>(result: Result<Value>) {
  if (result.ok) throw new Error('expected a failure')
  return result.error
}

function importedOf(result: Result<FileImportResult>) {
  const value = valueOf(result)
  if (value.kind !== 'imported') throw new Error('expected an imported result')
  return value.outcome
}

function onlyEntry() {
  expect(logger.entries).toHaveLength(1)
  const [entry] = logger.entries
  if (entry === undefined) throw new Error('no log entry')
  return entry
}

describe('importFromPdf success (criteria 1, 11)', () => {
  it('returns the imported draft, writes nothing to the database and logs one pdf summary with stage timings', async () => {
    const outcome = importedOf(await handlers.recipesImportFromPdf())
    expect(outcome).toMatchObject({ kind: 'complete', draft: { title: 'Pancakes' } })
    expect(countRows(store.db, 'recipes')).toBe(0)
    const entry = onlyEntry()
    expect(entry.level).toBe('info')
    expect(entry.fields).toMatchObject({ source: 'pdf', outcome: 'complete' })
    expect(entry.fields).not.toHaveProperty('target')
    expect(entry.fields['stages']).toEqual({ read_file: expect.any(Number), extract_pdf: expect.any(Number), parse_text: expect.any(Number) })
    expect(entry.fields['duration_ms']).toEqual(expect.any(Number))
  })

  it('hands the picked file to the reader and its bytes to the extractor', async () => {
    await handlers.recipesImportFromPdf()
    expect(readCalls).toEqual([{ path: SECRET_PATH }])
    expect(extractCalls).toBe(1)
  })

  it('logs the missing fields of a partial result', async () => {
    extractResult = () => Promise.resolve([pageOfLines(['Bread', 'Serves 4', 'Ingredients', '2 cups strong white bread flour', '1 tsp fine sea salt', '1 tsp instant yeast', '1 cup warm water', '1 tbsp olive oil for the bowl'])])
    const outcome = importedOf(await handlers.recipesImportFromPdf())
    expect(outcome.kind).toBe('partial')
    expect(onlyEntry().fields).toMatchObject({ outcome: 'partial' })
  })

  it('never puts the file path or name in any log entry', async () => {
    await handlers.recipesImportFromPdf()
    expect(JSON.stringify(logger.entries)).not.toMatch(/Secret Family|grandma-pie|\/Users\/someone/)
  })
})

describe('importFromPdf cancel (criterion 10, A6)', () => {
  beforeEach(() => {
    pickResult = () => Promise.resolve(null)
  })

  it('returns cancelled with no error and no log line at all', async () => {
    expect(valueOf(await handlers.recipesImportFromPdf())).toEqual({ kind: 'cancelled' })
    expect(logger.entries).toEqual([])
    expect(readCalls).toEqual([])
    expect(extractCalls).toBe(0)
  })

  it('works while another import is running, because the dialog is outside the single-flight guard', async () => {
    const held = deferred<ReadonlyArray<PdfPage>>()
    pickResult = () => Promise.resolve({ path: SECRET_PATH })
    extractResult = () => held.promise
    const running = handlers.recipesImportFromPdf()
    await vi.waitFor(() => expect(extractCalls).toBe(1))
    pickResult = () => Promise.resolve(null)
    expect(valueOf(await handlers.recipesImportFromPdf())).toEqual({ kind: 'cancelled' })
    expect(logger.entries).toEqual([])
    held.resolve([pageOfLines(RECIPE_LINES)])
    await running
  })

  it('does not leave the guard held after a cancel', async () => {
    await handlers.recipesImportFromPdf()
    pickResult = () => Promise.resolve({ path: SECRET_PATH })
    expect(importedOf(await handlers.recipesImportFromPdf()).kind).toBe('complete')
  })
})

describe('importFromPdf failures (criterion 8, A11, A12)', () => {
  it('maps a scanned PDF that reads as empty to IMPORT_OCR_NO_TEXT with a warn line for source pdf', async () => {
    extractResult = () => Promise.resolve([pageOfLines([])])
    const error = errorOf(await handlers.recipesImportFromPdf())
    expect(error.code).toBe('IMPORT_OCR_NO_TEXT')
    expect(error.userMessage).toContain("couldn't read any text in that PDF")
    expect(ocrCalls).toEqual([1])
    const entry = onlyEntry()
    expect(entry.level).toBe('warn')
    expect(entry.fields).toMatchObject({ source: 'pdf', status: 422 })
    expect(entry.fields['stages']).toEqual({
      read_file: expect.any(Number),
      extract_pdf: expect.any(Number),
      render_pdf: expect.any(Number),
      ocr: expect.any(Number),
      parse_text: expect.any(Number),
    })
  })

  it('maps text without a recipe to IMPORT_TEXT_NO_RECIPE', async () => {
    extractResult = () => Promise.resolve([pageOfLines(Array.from({ length: 6 }, () => 'Hello there this is a note about the meeting'))])
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('IMPORT_TEXT_NO_RECIPE')
  })

  it('passes a file reader failure through and records only read_file, without the path', async () => {
    readResult = () => Promise.resolve({ ok: false, failure: 'too_large' })
    const error = errorOf(await handlers.recipesImportFromPdf())
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.userMessage).toContain('larger than 20 MB')
    const entry = onlyEntry()
    expect(entry.fields['stages']).toEqual({ read_file: expect.any(Number) })
    expect(extractCalls).toBe(0)
    expect(JSON.stringify(logger.entries)).not.toMatch(/Secret Family|grandma-pie/)
  })

  it('keeps only an error code in the cause of a failed open', async () => {
    readResult = () => Promise.resolve({ ok: false, failure: 'cannot_open', errorCode: 'ENOENT' })
    errorOf(await handlers.recipesImportFromPdf())
    expect(onlyEntry().fields['cause']).toMatchObject({ code: 'ENOENT' })
    expect(JSON.stringify(logger.entries)).not.toMatch(/Secret Family|grandma-pie/)
  })

  it('rejects a non-PDF file as IMPORT_PDF_UNREADABLE before extraction', async () => {
    readResult = () => Promise.resolve({ ok: true, bytes: new TextEncoder().encode('hello') })
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('IMPORT_PDF_UNREADABLE')
    expect(extractCalls).toBe(0)
  })

  it('maps an unexpected extractor crash to INTERNAL_ERROR with an error-level line', async () => {
    extractResult = () => Promise.reject(new TypeError('kaboom'))
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('INTERNAL_ERROR')
    expect(onlyEntry().level).toBe('error')
  })

  it('maps a failing file dialog to INTERNAL_ERROR with one line, and releases everything', async () => {
    pickResult = () => Promise.reject(new Error('dialog exploded'))
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('INTERNAL_ERROR')
    expect(logger.entries).toHaveLength(1)
    pickResult = () => Promise.resolve({ path: SECRET_PATH })
    expect(importedOf(await handlers.recipesImportFromPdf()).kind).toBe('complete')
  })

  it('releases the guard after each kind of failure', async () => {
    extractResult = () => Promise.reject(new AppError(ERRORS.IMPORT_PDF_UNREADABLE, { params: { reason: 'x' } }))
    errorOf(await handlers.recipesImportFromPdf())
    extractResult = () => Promise.reject(new Error('boom'))
    errorOf(await handlers.recipesImportFromPdf())
    extractResult = () => Promise.resolve([pageOfLines(RECIPE_LINES)])
    expect(importedOf(await handlers.recipesImportFromPdf()).kind).toBe('complete')
  })
})

describe('importFromPdf timing (A6)', () => {
  it('starts duration_ms after the file is picked', async () => {
    pickResult = () => {
      clock += 100_000
      return Promise.resolve({ path: SECRET_PATH })
    }
    await handlers.recipesImportFromPdf()
    const duration = onlyEntry().fields['duration_ms']
    expect(duration).toEqual(expect.any(Number))
    expect(Number(duration)).toBeLessThan(1000)
  })
})

describe('single flight with PDF imports (criterion 11, A6)', () => {
  let held: Deferred<ReadonlyArray<PdfPage>>

  beforeEach(() => {
    held = deferred<ReadonlyArray<PdfPage>>()
    extractResult = () => held.promise
  })

  it('rejects a second PDF pick, and a paste with IMPORT_BUSY while one runs', async () => {
    const first = handlers.recipesImportFromPdf()
    await vi.waitFor(() => expect(extractCalls).toBe(1))
    clipboard.text = readTextFixture('no-headings.txt')
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('IMPORT_BUSY')
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('IMPORT_BUSY')
    expect(readCalls).toHaveLength(1)
    held.resolve([pageOfLines(RECIPE_LINES)])
    expect(importedOf(await first).kind).toBe('complete')
  })

  it('rejects a PDF import while a paste import is running', async () => {
    const heldClipboard = deferred<string>()
    vi.spyOn(clipboard, 'readText').mockReturnValueOnce(heldClipboard.promise)
    const pasting = handlers.recipesImportFromClipboard()
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('IMPORT_BUSY')
    heldClipboard.resolve(readTextFixture('no-headings.txt'))
    expect(valueOf(await pasting).kind).toBe('complete')
  })
})

describe('Paste routing through the handler (A1, A4, A5)', () => {
  it('records source clipboard for a payload and returns it', async () => {
    clipboard.text = readImportFixture('clipboard-canadianliving.json')
    const result = valueOf(await handlers.recipesImportFromClipboard())
    expect(result.source).toBe('clipboard')
    expect(onlyEntry().fields).toMatchObject({ source: 'clipboard' })
  })

  it('records source text for recipe text, with parse_clipboard and parse_text timings, and logs no pasted text', async () => {
    clipboard.text = readTextFixture('heading-variants.txt')
    const result = valueOf(await handlers.recipesImportFromClipboard())
    expect(result.source).toBe('text')
    expect(result.draft.title).toBe('Lemon Pancakes')
    const entry = onlyEntry()
    expect(entry.fields).toMatchObject({ source: 'text', outcome: 'complete' })
    expect(entry.fields['stages']).toEqual({ parse_clipboard: expect.any(Number), parse_text: expect.any(Number) })
    expect(JSON.stringify(entry)).not.toMatch(/Lemon|pancakes|flour/i)
    expect(countRows(store.db, 'recipes')).toBe(0)
  })

  it('attributes a failed text paste to source text', async () => {
    clipboard.text = 'just a short note'
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('IMPORT_TEXT_NO_RECIPE')
    expect(onlyEntry().fields).toMatchObject({ source: 'text', status: 422 })
    expect(JSON.stringify(logger.entries)).not.toContain('short note')
  })

  it('attributes a malformed bookmarklet payload to source clipboard', async () => {
    clipboard.text = '[not json'
    expect(errorOf(await handlers.recipesImportFromClipboard()).code).toBe('IMPORT_CLIPBOARD_INVALID')
    expect(onlyEntry().fields).toMatchObject({ source: 'clipboard' })
  })

  it('does not read the clipboard for a PDF import', async () => {
    const readText = vi.spyOn(clipboard, 'readText')
    await handlers.recipesImportFromPdf()
    expect(readText).not.toHaveBeenCalled()
  })
})

describe('importFromPdf result tagging', () => {
  it('tags an import as imported and a cancel as cancelled, never anything else', async () => {
    expect(valueOf(await handlers.recipesImportFromPdf()).kind).toBe('imported')
    pickResult = () => Promise.resolve(null)
    expect(valueOf(await handlers.recipesImportFromPdf())).toStrictEqual({ kind: 'cancelled' })
    expect(pickCalls).toBe(2)
  })
})
