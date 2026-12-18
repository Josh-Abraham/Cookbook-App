import { describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { pngHeaderBytes, readerOfFiles, recognizedItem } from '../testSupport/imageSupport'
import { pageOfLines, pdfHeaderBytes, RECIPE_LINES } from '../testSupport/pdfSupport'
import { importRecipeFromPdf, importRecipeFromPhotos } from './importRecipe'
import type { FileImportDependencies } from './importRecipe'
import type { HandwritingAvailability, HandwritingReader, PreparedImage } from './handwriting/handwritingReader'
import type { OcrReader, ReadingSummary, RecognizedItem } from './photos/ocrPort'
import type { PdfPage } from './pdf/pdfPage'
import { createStageTimer } from './stageTimer'

const RECIPE = RECIPE_LINES.join('\n')
const MODEL_RECIPE = ['Handwritten Pancakes', 'Ingredients', '4 cups flour', '1/2 cup oil', 'Instructions', 'Bake at 375° until golden brown on both sides of the pan.'].join('\n')
const STAMP = 'Scanned by Cookbook Test Lab - copy 1 of 1 - do not remove!'
const POOR = recognizedItem({ text: 'x7 ~~ ,', confidence: 25 })
const AVAILABLE: HandwritingAvailability = { kind: 'available' }

interface Setup {
  readonly tesseract?: (index: number) => RecognizedItem
  readonly model?: (call: number) => Promise<{ readonly text: string; readonly durationMs: number }>
  readonly availability?: HandwritingAvailability
}

interface Run {
  readonly dependencies: FileImportDependencies
  readonly prepared: Array<{ readonly page: number | null; readonly bytes: Uint8Array }>
  readonly modelCalls: PreparedImage[]
  readonly tesseractCalls: Array<number | null>
  readonly readings: ReadingSummary[]
}

function run(setup: Setup = {}): Run {
  const prepared: Run['prepared'] = []
  const modelCalls: PreparedImage[] = []
  const tesseractCalls: Array<number | null> = []
  const readings: ReadingSummary[] = []
  const tesseract = setup.tesseract ?? (() => POOR)
  const png = (id: number): PreparedImage => ({ png: Uint8Array.from([id]) })
  const ocr: OcrReader = {
    recognizeImage(bytes) {
      tesseractCalls.push(null)
      return Promise.resolve(tesseract(Number(bytes.at(-1))))
    },
    recognizePdfPage(_bytes, pageNumber) {
      tesseractCalls.push(pageNumber)
      return Promise.resolve(tesseract(pageNumber))
    },
    prepareImage(bytes) {
      prepared.push({ page: null, bytes })
      return Promise.resolve(png(Number(bytes.at(-1))))
    },
    preparePdfPage(bytes, pageNumber) {
      prepared.push({ page: pageNumber, bytes })
      return Promise.resolve(png(pageNumber))
    },
  }
  const handwriting: HandwritingReader = {
    read(image) {
      modelCalls.push(image)
      return (setup.model ?? (() => Promise.resolve({ text: MODEL_RECIPE, durationMs: 40 })))(modelCalls.length)
    },
  }
  let now = 0
  return {
    dependencies: { ocr, handwriting, handwritingAvailability: setup.availability ?? AVAILABLE, stages: createStageTimer(() => (now += 1)), onRead: (reading) => readings.push(reading) },
    prepared,
    modelCalls,
    tesseractCalls,
    readings,
  }
}

const photoBytes = (label: number): Uint8Array => Uint8Array.from([...pngHeaderBytes(100, 100), label])

function importPhotos(attempt: Run, count = 1) {
  const files = Object.fromEntries(Array.from({ length: count }, (_, index) => [`/p/IMG_${index + 1}.png`, photoBytes(index + 1)]))
  return importRecipeFromPhotos({ ...attempt.dependencies, fileReader: readerOfFiles(files) })(Array.from({ length: count }, (_, index) => ({ path: `/p/IMG_${index + 1}.png` })))
}

function importPdf(attempt: Run, pages: ReadonlyArray<PdfPage>) {
  return importRecipeFromPdf({ ...attempt.dependencies, extractor: { extract: () => Promise.resolve(pages) } })(pdfHeaderBytes())
}

async function failureOf(work: Promise<unknown>): Promise<AppError> {
  try {
    await work
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected a failure')
}

const withCoverage = (page: PdfPage, imageCoverage: number): PdfPage => ({ ...page, imageCoverage })
const scanPage = (pageNumber: number): PdfPage => pageOfLines([], pageNumber)

describe('photos and the handwriting reader', () => {
  it('reads a poorly recognised photo with the model, from the prepared canvas of that photo', async () => {
    const attempt = run()
    const outcome = await importPhotos(attempt)
    expect(outcome.draft.title).toBe('Handwritten Pancakes')
    expect(outcome.draft.ingredients).toEqual(['4 cups flour', '1/2 cup oil'])
    expect(outcome).toMatchObject({ readVia: 'ocr', handwritingReader: 'used' })
    expect(outcome).not.toHaveProperty('handwritingSkipped')
    expect(attempt.prepared).toEqual([{ page: null, bytes: photoBytes(1) }])
    expect(attempt.modelCalls).toEqual([{ png: Uint8Array.from([1]) }])
    expect(attempt.readings[0]?.handwriting).toEqual({ reader: 'used', pages: 1, durationMs: 40, skipped: 0 })
  })

  it('leaves a well-read photo to tesseract: the model is not asked and nothing is prepared', async () => {
    const attempt = run({ tesseract: () => recognizedItem({ text: RECIPE, confidence: 90 }) })
    const outcome = await importPhotos(attempt)
    expect(outcome.handwritingReader).toBe('not_needed')
    expect(attempt.modelCalls).toEqual([])
    expect(attempt.prepared).toEqual([])
  })

  it('treats confidence 59 as poor and 60 as fine for a photo with plenty of text', async () => {
    const poorAt59 = run({ tesseract: () => recognizedItem({ text: RECIPE, confidence: 59 }) })
    await importPhotos(poorAt59)
    expect(poorAt59.modelCalls).toHaveLength(1)
    const fineAt60 = run({ tesseract: () => recognizedItem({ text: RECIPE, confidence: 60 }) })
    await importPhotos(fineAt60)
    expect(fineAt60.modelCalls).toHaveLength(0)
  })

  it('keeps the tesseract text when the reader is unavailable and says so', async () => {
    const attempt = run({ tesseract: () => recognizedItem({ text: RECIPE, confidence: 30 }), availability: { kind: 'unavailable', reason: 'files_missing' } })
    const outcome = await importPhotos(attempt)
    expect(outcome.draft.title).toBe('Pancakes')
    expect(outcome.handwritingReader).toBe('unavailable')
    expect(attempt.modelCalls).toEqual([])
  })

  it('keeps the tesseract text when the reader fails to run after the availability check', async () => {
    const attempt = run({ tesseract: (label) => recognizedItem({ text: `${RECIPE}\nPage ${label} of my notes about this recipe`, confidence: 30 }), model: () => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE)) })
    const outcome = await importPhotos(attempt, 3)
    expect(outcome.draft.title).toBe('Pancakes')
    expect(outcome.handwritingReader).toBe('unavailable')
    expect(attempt.modelCalls).toHaveLength(1)
  })

  it('fails with the photo "took too long" error when the model is too slow', async () => {
    const attempt = run({ model: () => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_TOO_SLOW)) })
    const error = await failureOf(importPhotos(attempt))
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('it took too long to read')
  })

  it('lets a model crash through as INTERNAL_ERROR', async () => {
    const attempt = run({ model: () => Promise.reject(new AppError(ERRORS.INTERNAL_ERROR)) })
    expect((await failureOf(importPhotos(attempt))).code).toBe('INTERNAL_ERROR')
  })

  it('sends at most 5 photos to the model and reports the rest as skipped', async () => {
    const attempt = run({ tesseract: (label) => recognizedItem({ text: label <= 5 ? 'x' : RECIPE, confidence: 20 }) })
    const outcome = await importPhotos(attempt, 7)
    expect(attempt.modelCalls).toHaveLength(5)
    expect(outcome).toMatchObject({ handwritingReader: 'used', handwritingSkipped: 2 })
    expect(attempt.readings[0]?.handwriting).toMatchObject({ pages: 5, skipped: 2 })
  })

  it('reads photos with the model one at a time, in natural file order', async () => {
    const order: number[] = []
    let running = 0
    let overlapped = false
    const attempt = run({
      model: async (call) => {
        running += 1
        overlapped ||= running > 1
        order.push(call)
        await Promise.resolve()
        running -= 1
        return { text: `${MODEL_RECIPE}\nPage ${call} of my notes about this recipe`, durationMs: 1 }
      },
    })
    await importPhotos(attempt, 3)
    expect(order).toEqual([1, 2, 3])
    expect(overlapped).toBe(false)
    expect(attempt.prepared.map((entry) => entry.bytes.at(-1))).toEqual([1, 2, 3])
  })

  it('records the time the model took as the handwriting stage', async () => {
    const attempt = run({ model: () => Promise.resolve({ text: MODEL_RECIPE, durationMs: 1234 }) })
    await importPhotos(attempt)
    expect(attempt.dependencies.stages.durations().handwriting).toBe(1234)
  })
})

describe('PDFs and the handwriting reader', () => {
  it('reads a scan page with the model from that page', async () => {
    const attempt = run()
    const outcome = await importPdf(attempt, [scanPage(1)])
    expect(outcome.draft.title).toBe('Handwritten Pancakes')
    expect(outcome).toMatchObject({ readVia: 'ocr', handwritingReader: 'used' })
    expect(attempt.prepared).toEqual([{ page: 1, bytes: pdfHeaderBytes() }])
  })

  it('does not use the model for a scan page tesseract read well', async () => {
    const attempt = run({ tesseract: () => recognizedItem({ text: RECIPE, confidence: 85 }) })
    const outcome = await importPdf(attempt, [scanPage(1)])
    expect(outcome).toMatchObject({ readVia: 'ocr', handwritingReader: 'not_needed' })
    expect(attempt.modelCalls).toEqual([])
  })

  it('OCRs a scan with a 61-character stamp layer and lets the model text replace the layer', async () => {
    const stamped = withCoverage(pageOfLines([STAMP], 1), 0.95)
    expect(STAMP.replace(/\s/g, '').length).toBeLessThan(100)
    const attempt = run()
    const outcome = await importPdf(attempt, [stamped])
    expect(attempt.tesseractCalls).toEqual([1])
    expect(outcome.draft.title).toBe('Handwritten Pancakes')
    expect(JSON.stringify(outcome.draft)).not.toContain('Cookbook Test Lab')
  })

  it('keeps the text layer when the OCR text has fewer readable characters', async () => {
    const layerRecipe = pageOfLines(RECIPE_LINES, 1)
    const stampedScan = withCoverage(pageOfLines([STAMP], 2), 0.95)
    const attempt = run({ model: () => Promise.resolve({ text: 'ok', durationMs: 1 }) })
    const outcome = await importPdf(attempt, [layerRecipe, stampedScan])
    expect(attempt.tesseractCalls).toEqual([2])
    expect(outcome.draft.title).toBe('Pancakes')
    expect(JSON.stringify(outcome.draft)).toContain('Cookbook Test Lab')
  })

  it('does not OCR a text page with a hero photo covering most of it and 150+ characters', async () => {
    const hero = withCoverage(pageOfLines([...RECIPE_LINES, 'A long family note about this recipe that fills the page nicely.']), 0.7)
    const attempt = run()
    const outcome = await importPdf(attempt, [hero])
    expect(attempt.tesseractCalls).toEqual([])
    expect(outcome).toMatchObject({ readVia: 'text', handwritingReader: 'not_needed' })
  })

  it('does not OCR a full-page background texture with a full text layer', async () => {
    const attempt = run()
    await importPdf(attempt, [withCoverage(pageOfLines(RECIPE_LINES), 1)])
    expect(attempt.tesseractCalls).toEqual([])
  })

  it('OCRs a printed page with a short text layer and a big photo (the chocolate chip case)', async () => {
    const attempt = run()
    await importPdf(attempt, [withCoverage(pageOfLines([STAMP]), 0.9)])
    expect(attempt.tesseractCalls).toEqual([1])
  })

  it('counts only OCR candidates toward the 10-page scan cap', async () => {
    const textPages = [pageOfLines(RECIPE_LINES, 11), pageOfLines(RECIPE_LINES, 12)]
    const scans = Array.from({ length: 10 }, (_, index) => scanPage(index + 1))
    const attempt = run()
    await importPdf(attempt, [...scans, ...textPages])
    expect(attempt.tesseractCalls).toHaveLength(10)
  })

  it('refuses 11 candidates, counting stamped scans, before reading any page', async () => {
    const pages = [...Array.from({ length: 10 }, (_, index) => scanPage(index + 1)), withCoverage(pageOfLines([STAMP], 11), 0.9)]
    const attempt = run()
    const error = await failureOf(importPdf(attempt, pages))
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('more than 10 scanned pages')
    expect(attempt.tesseractCalls).toEqual([])
  })

  it('fails with the PDF "took too long" error when the model is too slow', async () => {
    const attempt = run({ model: () => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_TOO_SLOW)) })
    const error = await failureOf(importPdf(attempt, [scanPage(1)]))
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('it took too long to read')
  })

  it('sends at most 5 pages to the model and reports the rest as skipped', async () => {
    const attempt = run({ tesseract: (page) => recognizedItem({ text: page <= 5 ? 'x' : RECIPE, confidence: 10 }) })
    const outcome = await importPdf(attempt, Array.from({ length: 8 }, (_, index) => scanPage(index + 1)))
    expect(attempt.modelCalls).toHaveLength(5)
    expect(outcome).toMatchObject({ handwritingReader: 'used', handwritingSkipped: 3 })
  })

  it('does not call the model or say anything about it for a text-only PDF', async () => {
    const attempt = run()
    const outcome = await importPdf(attempt, [pageOfLines(RECIPE_LINES)])
    expect(outcome).toMatchObject({ readVia: 'text', handwritingReader: 'not_needed' })
    expect(outcome).not.toHaveProperty('handwritingSkipped')
    expect(attempt.readings).toEqual([{ readVia: 'text', count: 1, handwriting: { reader: 'not_needed', pages: 0, durationMs: 0, skipped: 0 } }])
  })

  it('says unavailable for a scan page when the reader cannot run, using the tesseract text', async () => {
    const attempt = run({ tesseract: () => recognizedItem({ text: RECIPE, confidence: 20 }), availability: { kind: 'unavailable', reason: 'unsupported_platform' } })
    const outcome = await importPdf(attempt, [scanPage(1)])
    expect(outcome).toMatchObject({ handwritingReader: 'unavailable', readVia: 'ocr' })
    expect(outcome.draft.title).toBe('Pancakes')
  })
})
