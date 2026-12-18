import { beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import type { FilePicker, PickedFile } from '../importing/files/filePicker'
import type { HandwritingAvailability, HandwritingRead, HandwritingReader } from '../importing/handwriting/handwritingReader'
import type { OcrReader } from '../importing/photos/ocrPort'
import type { PdfPage } from '../importing/pdf/pdfPage'
import { UNUSED_IMAGES } from '../testSupport/imageDoubles'
import { capturingLogger, openTestStore } from '../testSupport/fixtures'
import type { CapturingLogger } from '../testSupport/fixtures'
import { pngHeaderBytes, recognizedItem } from '../testSupport/imageSupport'
import { stubClipboard } from '../testSupport/importSupport'
import { pageOfLines, pdfHeaderBytes } from '../testSupport/pdfSupport'
import type { FileImportResult, Result } from './contract'
import { createHandlers } from './handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { Handlers } from './handlers'

const SECRET_DIRECTORY = '/Users/someone/Documents/Secret Family Recipes'
const SECRET_NAME = 'grandma-pie'
const MODEL_SECRET = 'Grandmother Mabel salted caramel'
const MODEL_TEXT = [`${MODEL_SECRET} Pancakes`, 'Ingredients', '4 cups flour', '1/2 cup oil', 'Instructions', 'Bake at 375° until golden brown on both sides of the pan.'].join('\n')

let logger: CapturingLogger
let handlers: Handlers
let availability: HandwritingAvailability
let readModel: (call: number) => Promise<HandwritingRead>
let modelCalls: number
let photoCount: number
let pages: ReadonlyArray<PdfPage>
let tesseractText: string

const ocr: OcrReader = {
  recognizeImage: () => Promise.resolve(recognizedItem({ text: 'x', confidence: 20 })),
  recognizePdfPage: () => Promise.resolve(recognizedItem({ text: tesseractText, confidence: 20 })),
  prepareImage: () => Promise.resolve({ png: new Uint8Array([1]) }),
  preparePdfPage: () => Promise.resolve({ png: new Uint8Array([1]) }),
}

const handwriting: HandwritingReader = {
  read: () => {
    modelCalls += 1
    return readModel(modelCalls)
  },
}

const filePicker: FilePicker = {
  pickPdf: () => Promise.resolve({ path: `${SECRET_DIRECTORY}/${SECRET_NAME}.pdf` }),
  pickPhotos: () => Promise.resolve(Array.from({ length: photoCount }, (_, index): PickedFile => ({ path: `${SECRET_DIRECTORY}/${SECRET_NAME}-${index}.png` }))),
  pickPicture: () => Promise.reject(new Error('pictures are not picked in these tests')),
}

beforeEach(() => {
  logger = capturingLogger()
  availability = { kind: 'available' }
  modelCalls = 0
  tesseractText = 'x'
  photoCount = 1
  pages = [pageOfLines([], 1)]
  readModel = () => Promise.resolve({ text: MODEL_TEXT, durationMs: 1234.6 })
  const store = openTestStore()
  handlers = createHandlers({
    recipes: store.recipes,
    images: UNUSED_IMAGES,
    categories: store.categories,
    importing: {
      clipboard: stubClipboard(),
      filePicker,
      fileReader: { read: () => Promise.resolve({ ok: true, bytes: Uint8Array.from([...pngHeaderBytes(100, 100), ...pdfHeaderBytes()]) }) },
      pdfExtractor: { extract: () => Promise.resolve(pages) },
      ocr,
      handwriting,
      get handwritingAvailability() {
        return availability
      },
      now: () => 0,
    },
    importGuard: createSingleFlight(),
    logger,
    newRequestId: () => 'req-1',
  })
})

function importedOf(result: Result<FileImportResult>) {
  if (!result.ok) throw new Error(`expected success, got ${result.error.code}`)
  if (result.value.kind !== 'imported') throw new Error('expected an imported result')
  return result.value.outcome
}

function onlyEntry() {
  expect(logger.entries).toHaveLength(1)
  const [entry] = logger.entries
  if (entry === undefined) throw new Error('no log entry')
  return entry
}

function expectNothingPrivateLogged(): void {
  expect(JSON.stringify(logger.entries)).not.toMatch(/Secret Family|grandma-pie|\/Users\/someone|Mabel|caramel|4 cups flour/i)
}

describe('the import log line for a PDF', () => {
  it('carries handwritingReader, the page count and the milliseconds rounded, and a handwriting stage', async () => {
    importedOf(await handlers.recipesImportFromPdf())
    const entry = onlyEntry()
    expect(entry.level).toBe('info')
    expect(entry.fields).toMatchObject({ source: 'pdf', readVia: 'ocr', pages: 1, handwritingReader: 'used', handwritingPages: 1, handwritingMs: 1235 })
    expect(entry.fields).not.toHaveProperty('handwritingSkipped')
    expect(entry.fields['stages']).toMatchObject({ handwriting: 1235 })
    expectNothingPrivateLogged()
  })

  it('says not_needed with zero pages and zero milliseconds when the text layer was enough', async () => {
    pages = [pageOfLines(MODEL_TEXT.split('\n'))]
    importedOf(await handlers.recipesImportFromPdf())
    expect(onlyEntry().fields).toMatchObject({ readVia: 'text', handwritingReader: 'not_needed', handwritingPages: 0, handwritingMs: 0 })
  })

  it('says unavailable and still imports with the tesseract text', async () => {
    availability = { kind: 'unavailable', reason: 'files_damaged' }
    const ocrText = [`${MODEL_SECRET} Pancakes`, 'Ingredients', '2 cups flour', '2 eggs', 'Instructions', 'Mix everything together and fry in a hot pan until golden brown.'].join('\n')
    tesseractText = ocrText
    const outcome = importedOf(await handlers.recipesImportFromPdf())
    expect(outcome.handwritingReader).toBe('unavailable')
    expect(onlyEntry().fields).toMatchObject({ handwritingReader: 'unavailable', handwritingPages: 0, handwritingMs: 0 })
    expectNothingPrivateLogged()
  })

  it('logs handwritingSkipped when the budget was spent', async () => {
    pages = Array.from({ length: 7 }, (_, index) => pageOfLines([], index + 1))
    readModel = (call) => Promise.resolve({ text: MODEL_TEXT.replace('Grandmother', `Grandmother ${call}`), durationMs: 10 })
    importedOf(await handlers.recipesImportFromPdf())
    expect(onlyEntry().fields).toMatchObject({ handwritingPages: 5, handwritingSkipped: 2, handwritingReader: 'used' })
  })

  it('logs a too-slow model as one warning with the PDF error and no private data', async () => {
    readModel = () => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_TOO_SLOW))
    const result = await handlers.recipesImportFromPdf()
    expect(result.ok).toBe(false)
    const entry = onlyEntry()
    expect(entry.level).toBe('warn')
    expect(entry.fields).toMatchObject({ source: 'pdf', code: 'IMPORT_PDF_UNREADABLE' })
    expectNothingPrivateLogged()
  })

  it('logs a model crash once as an error and never the exit output', async () => {
    readModel = () => Promise.reject(new AppError(ERRORS.INTERNAL_ERROR, { cause: { exitCode: 3, signal: null } }))
    expect((await handlers.recipesImportFromPdf()).ok).toBe(false)
    const entry = onlyEntry()
    expect(entry.level).toBe('error')
    expectNothingPrivateLogged()
  })
})

describe('the import log line for photos', () => {
  it('carries the handwriting fields next to images', async () => {
    importedOf(await handlers.recipesImportFromPhotos())
    const entry = onlyEntry()
    expect(entry.fields).toMatchObject({ source: 'photo', images: 1, handwritingReader: 'used', handwritingPages: 1, handwritingMs: 1235 })
    expect(entry.fields).not.toHaveProperty('pages')
    expectNothingPrivateLogged()
  })

  it('counts 7 photos as 5 pages read and 2 skipped', async () => {
    photoCount = 7
    readModel = (call) => Promise.resolve({ text: MODEL_TEXT.replace('Grandmother', `Grandmother ${call}`), durationMs: 10 })
    importedOf(await handlers.recipesImportFromPhotos())
    expect(onlyEntry().fields).toMatchObject({ images: 7, handwritingPages: 5, handwritingSkipped: 2 })
  })
})

describe('the outcome returned to the editor', () => {
  it('carries the handwriting status', async () => {
    expect(importedOf(await handlers.recipesImportFromPhotos())).toMatchObject({ readVia: 'ocr', handwritingReader: 'used' })
  })
})
