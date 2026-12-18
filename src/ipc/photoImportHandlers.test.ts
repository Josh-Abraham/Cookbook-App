import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UNUSED_IMAGES } from '../testSupport/imageDoubles'
import type { FilePicker, PickedFile } from '../importing/files/filePicker'
import type { FileReader } from '../importing/files/fileReader'
import type { OcrReader, RecognizedItem } from '../importing/photos/ocrPort'
import type { PdfPage } from '../importing/pdf/pdfPage'
import type { PdfTextExtractor } from '../importing/pdf/pdfTextExtractor'
import { capturingLogger, countRows, openTestStore } from '../testSupport/fixtures'
import type { CapturingLogger, TestStore } from '../testSupport/fixtures'
import { NO_HANDWRITING, pngHeaderBytes, recognizedItem, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import { deferred, stubClipboard } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import { pageOfLines, pdfHeaderBytes, RECIPE_LINES } from '../testSupport/pdfSupport'
import type { FileImportResult, Result } from './contract'
import { createHandlers } from './handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { Handlers } from './handlers'

const SECRET_DIRECTORY = '/Users/someone/Documents/Secret Family Recipes'
const SECRET_NAME = 'grandma-pie'
const RECOGNISED_SECRET = 'Grandmother Mabel salted caramel'

const RECIPE_TEXT = [`${RECOGNISED_SECRET} Pancakes`, 'Serves 4', 'Ingredients', '2 cups flour', '2 eggs', 'Instructions', 'Mix everything together and fry in a hot pan until golden brown on both sides.'].join('\n')

let store: TestStore
let logger: CapturingLogger
let pickResult: () => Promise<ReadonlyArray<PickedFile> | null>
let readResult: (file: PickedFile) => ReturnType<FileReader['read']>
let imageResult: (bytes: Uint8Array) => Promise<RecognizedItem>
let pageResult: (pageNumber: number) => Promise<RecognizedItem>
let extractResult: () => Promise<ReadonlyArray<PdfPage>>
let pickCalls: number
let readCalls: PickedFile[]
let imageCalls: number
let handlers: Handlers

const photo = (name: string): PickedFile => ({ path: `${SECRET_DIRECTORY}/${name}.png` })

const filePicker: FilePicker = {
  pickPdf: () => Promise.resolve({ path: `${SECRET_DIRECTORY}/${SECRET_NAME}.pdf` }),
  pickPhotos: () => {
    pickCalls += 1
    return pickResult()
  },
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
  recognizeImage: (bytes) => {
    imageCalls += 1
    return imageResult(bytes)
  },
  recognizePdfPage: (_bytes, pageNumber) => pageResult(pageNumber),
}
const pdfExtractor: PdfTextExtractor = { extract: () => extractResult() }

beforeEach(() => {
  store = openTestStore()
  logger = capturingLogger()
  pickCalls = 0
  readCalls = []
  imageCalls = 0
  pickResult = () => Promise.resolve([photo('IMG_1')])
  readResult = () => Promise.resolve({ ok: true, bytes: pngHeaderBytes(100, 100) })
  imageResult = () => Promise.resolve(recognizedItem({ text: RECIPE_TEXT, confidence: 91.6, passes: 1, prepareMs: 3, ocrMs: 4 }))
  pageResult = () => Promise.resolve(recognizedItem({ text: RECIPE_TEXT, confidence: 80, passes: 5 }))
  extractResult = () => Promise.resolve([pageOfLines(RECIPE_LINES)])
  let clock = 0
  handlers = createHandlers({
    recipes: store.recipes,
    images: UNUSED_IMAGES,
    categories: store.categories,
    importing: {
      clipboard: stubClipboard(),
      filePicker,
      fileReader,
      pdfExtractor,
      ocr,
      ...NO_HANDWRITING,
      now: () => (clock += 5),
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

function expectNothingPrivateLogged(): void {
  expect(JSON.stringify(logger.entries)).not.toMatch(/Secret Family|grandma-pie|IMG_1|\/Users\/someone|Mabel|caramel/i)
}

describe('importFromPhotos success', () => {
  it('returns an imported draft tagged readVia ocr and writes nothing to the database', async () => {
    const outcome = importedOf(await handlers.recipesImportFromPhotos())
    expect(outcome).toMatchObject({ kind: 'complete', readVia: 'ocr' })
    expect(outcome.draft.ingredients).toEqual(['2 cups flour', '2 eggs'])
    expect(countRows(store.db, 'recipes')).toBe(0)
  })

  it('logs one photo summary with images, passes, rounded mean confidence, readVia and every stage', async () => {
    await handlers.recipesImportFromPhotos()
    const entry = onlyEntry()
    expect(entry.level).toBe('info')
    expect(entry.fields).toMatchObject({ source: 'photo', outcome: 'complete', readVia: 'ocr', images: 1, passes: 1, meanConfidence: 92 })
    expect(entry.fields).not.toHaveProperty('pages')
    expect(entry.fields).not.toHaveProperty('target')
    expect(entry.fields['stages']).toEqual({ read_file: expect.any(Number), decode_image: 3, ocr: 4, parse_text: expect.any(Number) })
    expectNothingPrivateLogged()
  })

  it('counts every chosen photo in images and sums the passes', async () => {
    pickResult = () => Promise.resolve([photo('IMG_1'), photo('IMG_2'), photo('IMG_3')])
    const texts = [RECIPE_TEXT.split('\n').slice(0, 3).join('\n'), RECIPE_TEXT.split('\n').slice(3, 5).join('\n'), RECIPE_TEXT.split('\n').slice(5).join('\n')]
    imageResult = () => Promise.resolve(recognizedItem({ text: texts[imageCalls - 1] ?? '', confidence: 70, passes: 2 }))
    importedOf(await handlers.recipesImportFromPhotos())
    expect(onlyEntry().fields).toMatchObject({ images: 3, passes: 6, meanConfidence: 70 })
  })

  it('never logs a path, a file name or recognised text, even when the import fails after reading', async () => {
    imageResult = () => Promise.resolve(recognizedItem({ text: `${RECOGNISED_SECRET} and nothing else of use in this photo at all` }))
    errorOf(await handlers.recipesImportFromPhotos())
    expectNothingPrivateLogged()
  })
})

describe('importFromPhotos cancel', () => {
  beforeEach(() => {
    pickResult = () => Promise.resolve(null)
  })

  it('returns cancelled with no error and no log line, and reads nothing', async () => {
    expect(valueOf(await handlers.recipesImportFromPhotos())).toEqual({ kind: 'cancelled' })
    expect(logger.entries).toEqual([])
    expect(readCalls).toEqual([])
    expect(imageCalls).toBe(0)
  })

  it('works while another import is running, because the dialog is outside the single-flight guard', async () => {
    const held = deferred<RecognizedItem>()
    pickResult = () => Promise.resolve([photo('IMG_1')])
    imageResult = () => held.promise
    const running = handlers.recipesImportFromPhotos()
    await vi.waitFor(() => expect(imageCalls).toBe(1))
    pickResult = () => Promise.resolve(null)
    expect(valueOf(await handlers.recipesImportFromPhotos())).toEqual({ kind: 'cancelled' })
    expect(logger.entries).toEqual([])
    held.resolve(recognizedItem({ text: RECIPE_TEXT }))
    expect(importedOf(await running).kind).toBe('complete')
  })

  it('does not leave the guard held after a cancel', async () => {
    await handlers.recipesImportFromPhotos()
    pickResult = () => Promise.resolve([photo('IMG_1')])
    expect(importedOf(await handlers.recipesImportFromPhotos()).kind).toBe('complete')
  })
})

describe('importFromPhotos failures', () => {
  it('rejects 11 photos with a warn line for source photo, before reading any file', async () => {
    pickResult = () => Promise.resolve(Array.from({ length: 11 }, (_, index) => photo(`IMG_${index + 1}`)))
    const error = errorOf(await handlers.recipesImportFromPhotos())
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.userMessage).toContain('more than 10 photos were chosen')
    expect(readCalls).toEqual([])
    const entry = onlyEntry()
    expect(entry.level).toBe('warn')
    expect(entry.fields).toMatchObject({ source: 'photo', status: 422, code: 'IMPORT_IMAGE_UNREADABLE' })
  })

  it('passes a file reader failure through with only the system error code in the cause', async () => {
    readResult = () => Promise.resolve({ ok: false, failure: 'cannot_open', errorCode: 'ENOENT' })
    const error = errorOf(await handlers.recipesImportFromPhotos())
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.userMessage).toContain("couldn't be opened")
    expect(onlyEntry().fields['cause']).toMatchObject({ code: 'ENOENT' })
    expect(onlyEntry().fields['stages']).toEqual({ read_file: expect.any(Number) })
    expectNothingPrivateLogged()
  })

  it('reports a file over 25 MB', async () => {
    readResult = () => Promise.resolve({ ok: false, failure: 'too_large' })
    expect(errorOf(await handlers.recipesImportFromPhotos()).userMessage).toContain('larger than 25 MB')
  })

  it('maps a HEIC photo to the save-as-JPEG reason without recognising it', async () => {
    readResult = () => Promise.resolve({ ok: true, bytes: Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]) })
    const error = errorOf(await handlers.recipesImportFromPhotos())
    expect(error.userMessage).toContain('save it as JPEG and try again')
    expect(imageCalls).toBe(0)
  })

  it('maps a blank photo to IMPORT_OCR_NO_TEXT naming a photo, with the reading fields in the warn line', async () => {
    imageResult = () => Promise.resolve(recognizedItem({ text: '', confidence: 12, passes: 5 }))
    const error = errorOf(await handlers.recipesImportFromPhotos())
    expect(error.code).toBe('IMPORT_OCR_NO_TEXT')
    expect(error.userMessage).toContain("couldn't read any text in that photo")
    expect(onlyEntry().fields).toMatchObject({ source: 'photo', status: 422, readVia: 'ocr', images: 1, passes: 5, meanConfidence: 12 })
  })

  it('maps readable text without a recipe to IMPORT_TEXT_NO_RECIPE', async () => {
    imageResult = () => Promise.resolve(recognizedItem({ text: Array.from({ length: 6 }, () => 'Hello there this is a note about the meeting').join('\n') }))
    expect(errorOf(await handlers.recipesImportFromPhotos()).code).toBe('IMPORT_TEXT_NO_RECIPE')
  })

  it('maps an unexpected recognition crash to INTERNAL_ERROR with an error-level line', async () => {
    imageResult = () => Promise.reject(new TypeError('kaboom'))
    expect(errorOf(await handlers.recipesImportFromPhotos()).code).toBe('INTERNAL_ERROR')
    expect(onlyEntry().level).toBe('error')
    expectNothingPrivateLogged()
  })

  it('maps a failing file dialog to INTERNAL_ERROR with one line, and releases everything', async () => {
    pickResult = () => Promise.reject(new Error('dialog exploded'))
    expect(errorOf(await handlers.recipesImportFromPhotos()).code).toBe('INTERNAL_ERROR')
    expect(logger.entries).toHaveLength(1)
    pickResult = () => Promise.resolve([photo('IMG_1')])
    expect(importedOf(await handlers.recipesImportFromPhotos()).kind).toBe('complete')
  })

  it('releases the guard after a failed photo import', async () => {
    imageResult = () => Promise.reject(new Error('boom'))
    errorOf(await handlers.recipesImportFromPhotos())
    imageResult = () => Promise.resolve(recognizedItem({ text: RECIPE_TEXT }))
    expect(importedOf(await handlers.recipesImportFromPhotos()).kind).toBe('complete')
  })
})

describe('single flight with photo imports', () => {
  let held: Deferred<RecognizedItem>

  beforeEach(() => {
    held = deferred<RecognizedItem>()
    imageResult = () => held.promise
  })

  it('rejects a second photo import and a PDF import with IMPORT_BUSY while photos are being read, without reading anything', async () => {
    const first = handlers.recipesImportFromPhotos()
    await vi.waitFor(() => expect(imageCalls).toBe(1))
    expect(errorOf(await handlers.recipesImportFromPhotos()).code).toBe('IMPORT_BUSY')
    expect(errorOf(await handlers.recipesImportFromPdf()).code).toBe('IMPORT_BUSY')
    expect(readCalls).toHaveLength(1)
    held.resolve(recognizedItem({ text: RECIPE_TEXT }))
    expect(importedOf(await first).kind).toBe('complete')
  })

  it('rejects a photo import while a PDF import is running', async () => {
    const heldPdf = deferred<ReadonlyArray<PdfPage>>()
    extractResult = () => heldPdf.promise
    readResult = (file) => Promise.resolve({ ok: true, bytes: file.path.endsWith('.pdf') ? pdfHeaderBytes() : pngHeaderBytes(10, 10) })
    const pdf = handlers.recipesImportFromPdf()
    await vi.waitFor(() => expect(readCalls).toHaveLength(1))
    expect(errorOf(await handlers.recipesImportFromPhotos()).code).toBe('IMPORT_BUSY')
    heldPdf.resolve([pageOfLines(RECIPE_LINES)])
    expect(importedOf(await pdf).kind).toBe('complete')
  })
})

describe('importFromPdf reading fields', () => {
  beforeEach(() => {
    readResult = () => Promise.resolve({ ok: true, bytes: pdfHeaderBytes() })
  })

  it('logs readVia text and the page count, with no passes or confidence, for a PDF with text', async () => {
    const outcome = importedOf(await handlers.recipesImportFromPdf())
    expect(outcome.readVia).toBe('text')
    const entry = onlyEntry()
    expect(entry.fields).toMatchObject({ source: 'pdf', readVia: 'text', pages: 1 })
    expect(entry.fields).not.toHaveProperty('passes')
    expect(entry.fields).not.toHaveProperty('meanConfidence')
    expect(entry.fields).not.toHaveProperty('images')
  })

  it('logs readVia ocr with pages, passes and mean confidence, and the render_pdf and ocr stages, for a scan', async () => {
    extractResult = () => Promise.resolve([pageOfLines([], 1), pageOfLines([], 2)])
    pageResult = (pageNumber) => Promise.resolve(recognizedItem({ text: pageNumber === 1 ? RECIPE_TEXT.split('\n').slice(0, 5).join('\n') : RECIPE_TEXT.split('\n').slice(5).join('\n'), confidence: 85, passes: 1 + pageNumber, prepareMs: 2, ocrMs: 6 }))
    const outcome = importedOf(await handlers.recipesImportFromPdf())
    expect(outcome.readVia).toBe('ocr')
    const entry = onlyEntry()
    expect(entry.fields).toMatchObject({ source: 'pdf', readVia: 'ocr', pages: 2, passes: 5, meanConfidence: 85 })
    expect(entry.fields).not.toHaveProperty('images')
    expect(entry.fields['stages']).toEqual({ read_file: expect.any(Number), extract_pdf: expect.any(Number), render_pdf: 4, ocr: 12, parse_text: expect.any(Number) })
    expectNothingPrivateLogged()
  })

  it('refuses a scan of 11 pages with the scanned-pages reason', async () => {
    extractResult = () => Promise.resolve(Array.from({ length: 11 }, (_, index) => pageOfLines([], index + 1)))
    const error = errorOf(await handlers.recipesImportFromPdf())
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.userMessage).toContain('it has more than 10 scanned pages')
  })
})
