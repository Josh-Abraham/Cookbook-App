import { describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import type { PickedFile } from './files/filePicker'
import type { FileReader } from './files/fileReader'
import type { ReadingSummary } from './photos/ocrPort'
import { bmpHeaderBytes, heicBytes, jpegHeaderBytes, pngHeaderBytes, readerOfFiles, NO_HANDWRITING, recognizedItem, recordingOcr } from '../testSupport/imageSupport'
import { pageOfLines, pdfHeaderBytes, RECIPE_LINES } from '../testSupport/pdfSupport'
import { importRecipeFromPdf, importRecipeFromPhotos } from './importRecipe'
import type { PdfPage } from './pdf/pdfPage'
import type { PdfTextExtractor } from './pdf/pdfTextExtractor'
import { createStageTimer } from './stageTimer'

const MB = 1024 * 1024

function timer() {
  let now = 0
  return createStageTimer(() => (now += 5))
}

async function failureOf(work: () => Promise<unknown>): Promise<AppError> {
  try {
    await work()
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected a failure')
}

const picked = (...paths: string[]): ReadonlyArray<PickedFile> => paths.map((path) => ({ path }))

const PNG = pngHeaderBytes(100, 100)

function photoBytes(label: number): Uint8Array {
  return Uint8Array.from([...pngHeaderBytes(100, 100), label])
}

function labelOf(bytes: Uint8Array): number {
  return bytes[bytes.length - 1] ?? -1
}

function importPhotos(options: { readonly reader: FileReader; readonly ocr: ReturnType<typeof recordingOcr> }) {
  const stages = timer()
  const readings: ReadingSummary[] = []
  return {
    stages,
    readings,
    run: (files: ReadonlyArray<PickedFile>) => importRecipeFromPhotos({ fileReader: options.reader, ocr: options.ocr, ...NO_HANDWRITING, stages, onRead: (reading) => readings.push(reading) })(files),
  }
}

const UNAVAILABLE_SUMMARY = { reader: 'unavailable', pages: 0, durationMs: 0, skipped: 0 } as const
const NOT_NEEDED_SUMMARY = { reader: 'not_needed', pages: 0, durationMs: 0, skipped: 0 } as const

const TEXT_OF_RECIPE = RECIPE_LINES.join('\n')

const SPLIT_FIRST = ['Butter Chicken', 'Serves: 3', 'Ingredients', '1/2 cup plain yoghurt', '1 tbsp lemon juice', '1 tsp tumeric powder', '2 cloves garlic, crushed'].join('\n')
const SPLIT_SECOND = ['Instructions', '1. Combine the marinade ingredients with the chicken in a bowl.', '2. Cover and refrigerate overnight, or up to 24 hours.', '3. Cook the chicken in a hot pan until browned all over.'].join('\n')
const SPLIT_SECOND_CONTINUED = ['Butter Chicken (continued)', SPLIT_SECOND].join('\n')

describe('importRecipeFromPhotos limits and order', () => {
  it('accepts 10 photos and reads each', async () => {
    const files = Array.from({ length: 10 }, (_, index) => `/p/IMG_${index + 1}.png`)
    const reader = readerOfFiles(Object.fromEntries(files.map((path) => [path, PNG])))
    const ocr = recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE }))
    await importPhotos({ reader, ocr }).run(picked(...files))
    expect(reader.reads).toHaveLength(10)
    expect(ocr.images).toHaveLength(10)
  })

  it('rejects 11 photos before reading any file, with the "more than 10 photos" reason', async () => {
    const files = Array.from({ length: 11 }, (_, index) => `/p/IMG_${index + 1}.png`)
    const reader = readerOfFiles(Object.fromEntries(files.map((path) => [path, PNG])))
    const ocr = recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE }))
    const error = await failureOf(() => importPhotos({ reader, ocr }).run(picked(...files)))
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('more than 10 photos were chosen')
    expect(reader.reads).toEqual([])
    expect(ocr.images).toEqual([])
  })

  it('reads in natural file-name order whatever order the dialog returned, one photo at a time', async () => {
    const events: string[] = []
    const bytes: Record<string, Uint8Array> = { '/p/IMG_10.png': photoBytes(10), '/p/IMG_2.png': photoBytes(2), '/p/IMG_1.png': photoBytes(1) }
    const reader: FileReader = {
      read(file) {
        events.push(`read ${file.path}`)
        const found = bytes[file.path]
        return Promise.resolve(found === undefined ? { ok: false, failure: 'cannot_open' } : { ok: true, bytes: found })
      },
    }
    const ocr = recordingOcr((photo) => {
      events.push(`ocr ${labelOf(photo)}`)
      return recognizedItem({ text: `${TEXT_OF_RECIPE} ${labelOf(photo)}` })
    })
    await importPhotos({ reader, ocr }).run(picked('/p/IMG_10.png', '/p/IMG_2.png', '/p/IMG_1.png'))
    expect(events).toEqual(['read /p/IMG_1.png', 'ocr 1', 'read /p/IMG_2.png', 'ocr 2', 'read /p/IMG_10.png', 'ocr 10'])
  })

  it('asks the file reader for at most 25 MB', async () => {
    const reader = readerOfFiles({ '/p/a.png': PNG })
    await importPhotos({ reader, ocr: recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE })) }).run(picked('/p/a.png'))
    expect(reader.reads).toEqual([{ file: { path: '/p/a.png' }, maxBytes: 25 * MB }])
  })
})

describe('importRecipeFromPhotos file failures', () => {
  const failing = (failure: 'too_large' | 'cannot_open' | 'changed' | 'not_a_file'): FileReader => ({ read: () => Promise.resolve({ ok: false, failure, errorCode: 'EBUSY' }) })
  const never = recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE }))

  it.each([
    ['too_large', 'larger than 25 MB'],
    ['cannot_open', "couldn't be opened"],
    ['not_a_file', "couldn't be opened"],
    ['changed', 'changed while it was being read'],
  ] as const)('maps %s to IMPORT_IMAGE_UNREADABLE saying %s', async (failure, reason) => {
    const error = await failureOf(() => importPhotos({ reader: failing(failure), ocr: never }).run(picked('/Users/me/Secret/card.png')))
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain(reason)
    expect(JSON.stringify([error.message, error.userMessage, error.cause])).not.toMatch(/Secret|card\.png|\/Users/)
    expect(never.images).toEqual([])
  })

  it('stops at the first bad photo: later photos are neither read nor recognised, and the earlier result is discarded', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': PNG, '/p/IMG_2.heic': heicBytes('heic'), '/p/IMG_3.png': PNG })
    const ocr = recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE }))
    const error = await failureOf(() => importPhotos({ reader, ocr }).run(picked('/p/IMG_1.png', '/p/IMG_2.heic', '/p/IMG_3.png')))
    expect(error.message).toContain('iPhone HEIC photo')
    expect(reader.reads.map((read) => read.file.path)).toEqual(['/p/IMG_1.png', '/p/IMG_2.heic'])
    expect(ocr.images).toHaveLength(1)
  })
})

describe('importRecipeFromPhotos checks the header before anything decodes the file', () => {
  const ocr = () => recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE }))

  it.each([
    ['an iPhone HEIC photo named .jpg', 'IMG_1.jpg', heicBytes('heic'), 'iPhone HEIC photo; save it as JPEG'],
    ['a TIFF named .png', 'scan.png', Uint8Array.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]), 'not a photo Cookbook can read'],
    ['a text file named .jpg', 'notes.jpg', new TextEncoder().encode('1 cup flour'), 'not a photo Cookbook can read'],
    ['a PDF named .png', 'recipe.png', pdfHeaderBytes(), 'not a photo Cookbook can read'],
    ['an empty file', 'empty.png', new Uint8Array(0), 'not a photo Cookbook can read'],
    ['a 50 MP + 1 PNG with no pixel data', 'huge.png', pngHeaderBytes(50_000_001, 1), 'more than 50 megapixels'],
    ['a 10001 x 5000 JPEG with no pixel data', 'huge.jpg', jpegHeaderBytes(10_001, 5_000), 'more than 50 megapixels'],
    ['a PNG whose header is cut short', 'cut.png', pngHeaderBytes(10, 10).subarray(0, 14), 'not a photo Cookbook can read'],
  ])('rejects %s without recognising it', async (_name, name, bytes, reason) => {
    const reader = readerOfFiles({ [`/p/${name}`]: bytes })
    const recognizer = ocr()
    const error = await failureOf(() => importPhotos({ reader, ocr: recognizer }).run(picked(`/p/${name}`)))
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain(reason)
    expect(recognizer.images).toEqual([])
  })

  it('accepts exactly 50 megapixels from the header and passes the bytes on', async () => {
    const bytes = pngHeaderBytes(10_000, 5_000)
    const reader = readerOfFiles({ '/p/big.png': bytes })
    const recognizer = ocr()
    await importPhotos({ reader, ocr: recognizer }).run(picked('/p/big.png'))
    expect(recognizer.images).toEqual([bytes])
  })

  it('accepts a BMP', async () => {
    const reader = readerOfFiles({ '/p/a.bmp': bmpHeaderBytes(10, 10) })
    const recognizer = ocr()
    await importPhotos({ reader, ocr: recognizer }).run(picked('/p/a.bmp'))
    expect(recognizer.images).toHaveLength(1)
  })
})

describe('importRecipeFromPhotos outcomes', () => {
  it('tags the outcome readVia ocr and reports passes and rounded mean confidence', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': PNG, '/p/IMG_2.png': PNG })
    const answers = [recognizedItem({ text: SPLIT_FIRST, confidence: 80, passes: 1 }), recognizedItem({ text: SPLIT_SECOND, confidence: 71, passes: 5 })]
    const ocr = recordingOcr((_bytes, index) => answers[index] ?? recognizedItem())
    const attempt = importPhotos({ reader, ocr })
    const outcome = await attempt.run(picked('/p/IMG_1.png', '/p/IMG_2.png'))
    expect(outcome.readVia).toBe('ocr')
    expect(attempt.readings).toEqual([{ readVia: 'ocr', count: 2, passes: 6, meanConfidence: 76, handwriting: NOT_NEEDED_SUMMARY }])
  })

  it('records read_file, decode_image, ocr and parse_text stages, and no PDF stage', async () => {
    const reader = readerOfFiles({ '/p/a.png': PNG })
    const attempt = importPhotos({ reader, ocr: recordingOcr(() => recognizedItem({ text: TEXT_OF_RECIPE, prepareMs: 7, ocrMs: 11 })) })
    await attempt.run(picked('/p/a.png'))
    expect(attempt.stages.durations()).toMatchObject({ decode_image: 7, ocr: 11 })
    expect(Object.keys(attempt.stages.durations()).sort()).toEqual(['decode_image', 'ocr', 'parse_text', 'read_file'])
  })

  it('imports a recipe split over two photos as one complete recipe, even when the dialog returned them in reverse', async () => {
    const reader = readerOfFiles({ '/p/IMG_2.png': photoBytes(2), '/p/IMG_10.png': photoBytes(10) })
    const ocr = recordingOcr((bytes) => recognizedItem({ text: labelOf(bytes) === 2 ? SPLIT_FIRST : SPLIT_SECOND }))
    const outcome = await importPhotos({ reader, ocr }).run(picked('/p/IMG_10.png', '/p/IMG_2.png'))
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.title).toBe('Butter Chicken')
    expect(outcome.draft.ingredients).toEqual(['1/2 cup plain yoghurt', '1 tbsp lemon juice', '1 tsp tumeric powder', '2 cloves garlic, crushed'])
    expect(outcome.draft.instructions).toHaveLength(3)
    expect(outcome.draft.instructions[0]).toContain('Combine the marinade ingredients')
  })

  it('imports a split recipe whose second photo starts with a "continued" header', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': photoBytes(1), '/p/IMG_2.png': photoBytes(2) })
    const ocr = recordingOcr((bytes) => recognizedItem({ text: labelOf(bytes) === 1 ? SPLIT_FIRST : SPLIT_SECOND_CONTINUED }))
    const outcome = await importPhotos({ reader, ocr }).run(picked('/p/IMG_1.png', '/p/IMG_2.png'))
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.title).toBe('Butter Chicken')
    expect(outcome.draft.ingredients).toHaveLength(4)
    expect(outcome.draft.ingredients.join(' ')).not.toMatch(/continued/i)
    expect(outcome.draft.instructions).toHaveLength(3)
    expect(outcome.draft.instructions.join(' ')).not.toMatch(/continued/i)
  })

  it('keeps the title when the second photo repeats it as its running header', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': photoBytes(1), '/p/IMG_2.png': photoBytes(2) })
    const ocr = recordingOcr((bytes) => recognizedItem({ text: labelOf(bytes) === 1 ? SPLIT_FIRST : `Butter Chicken\n${SPLIT_SECOND}` }))
    const outcome = await importPhotos({ reader, ocr }).run(picked('/p/IMG_1.png', '/p/IMG_2.png'))
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.title).toBe('Butter Chicken')
    expect(outcome.draft.ingredients).toHaveLength(4)
  })

  it('does not drop a line that merely repeats on both photos from the middle of the text', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': photoBytes(1), '/p/IMG_2.png': photoBytes(2) })
    const ocr = recordingOcr((bytes) => recognizedItem({ text: labelOf(bytes) === 1 ? SPLIT_FIRST : SPLIT_SECOND }))
    const outcome = await importPhotos({ reader, ocr }).run(picked('/p/IMG_1.png', '/p/IMG_2.png'))
    expect(outcome.draft.ingredients).toContain('2 cloves garlic, crushed')
  })

  it('counts readable characters across all photos together: 99 is no text, 100 is not', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': photoBytes(1), '/p/IMG_2.png': photoBytes(2) })
    const split = (first: number, second: number) => recordingOcr((bytes) => recognizedItem({ text: (labelOf(bytes) === 1 ? 'a' : 'b').repeat(labelOf(bytes) === 1 ? first : second) }))
    const under = await failureOf(() => importPhotos({ reader, ocr: split(50, 49) }).run(picked('/p/IMG_1.png', '/p/IMG_2.png')))
    expect(under.code).toBe('IMPORT_OCR_NO_TEXT')
    const enough = await failureOf(() => importPhotos({ reader, ocr: split(50, 50) }).run(picked('/p/IMG_1.png', '/p/IMG_2.png')))
    expect(enough.code).toBe('IMPORT_TEXT_NO_RECIPE')
  })

  it('names one photo and several photos differently in the no-text error', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': PNG, '/p/IMG_2.png': PNG })
    const blank = () => recordingOcr(() => recognizedItem({ text: '' }))
    const single = await failureOf(() => importPhotos({ reader, ocr: blank() }).run(picked('/p/IMG_1.png')))
    expect(single.code).toBe('IMPORT_OCR_NO_TEXT')
    expect(single.status).toBe(422)
    expect(single.userMessage).toBe("Cookbook couldn't read any text in that photo. Try a sharper, well-lit photo taken straight on.")
    const several = await failureOf(() => importPhotos({ reader, ocr: blank() }).run(picked('/p/IMG_1.png', '/p/IMG_2.png')))
    expect(several.userMessage).toBe("Cookbook couldn't read any text in those photos. Try a sharper, well-lit photo taken straight on.")
  })

  it('reports enough text without ingredients or steps as IMPORT_TEXT_NO_RECIPE', async () => {
    const reader = readerOfFiles({ '/p/a.png': PNG })
    const ocr = recordingOcr(() => recognizedItem({ text: Array.from({ length: 6 }, () => 'Hello there this is a note about the meeting').join('\n') }))
    const error = await failureOf(() => importPhotos({ reader, ocr }).run(picked('/p/a.png')))
    expect(error.code).toBe('IMPORT_TEXT_NO_RECIPE')
  })

  it('lets a recognition failure through and does not read later photos', async () => {
    const reader = readerOfFiles({ '/p/IMG_1.png': PNG, '/p/IMG_2.png': PNG })
    const ocr = recordingOcr(() => {
      throw new AppError({ code: 'IMPORT_IMAGE_UNREADABLE', message: 'x', status: 422 })
    })
    await expect(importPhotos({ reader, ocr }).run(picked('/p/IMG_1.png', '/p/IMG_2.png'))).rejects.toBeInstanceOf(AppError)
    expect(reader.reads).toHaveLength(1)
  })

  it('treats an empty selection as no text rather than crashing', async () => {
    const error = await failureOf(() => importPhotos({ reader: readerOfFiles({}), ocr: recordingOcr(() => recognizedItem()) }).run([]))
    expect(error.code).toBe('IMPORT_OCR_NO_TEXT')
  })
})

function extractorOf(pages: ReadonlyArray<PdfPage>): PdfTextExtractor {
  return { extract: () => Promise.resolve(pages) }
}

function importPdf(pages: ReadonlyArray<PdfPage>, ocr: ReturnType<typeof recordingOcr>) {
  const stages = timer()
  const readings: ReadingSummary[] = []
  return {
    stages,
    readings,
    run: () => importRecipeFromPdf({ extractor: extractorOf(pages), ocr, ...NO_HANDWRITING, stages, onRead: (reading) => readings.push(reading) })(pdfHeaderBytes()),
  }
}

const scanPage = (pageNumber: number) => pageOfLines([], pageNumber)
const TEXT_PAGE_LINES = ['Pancakes', 'Serves 4', 'Ingredients', '2 cups flour', '2 eggs']

describe('importRecipeFromPdf scanned pages', () => {
  it('does not OCR a PDF whose pages all have text, and tags it readVia text', async () => {
    const ocr = recordingOcr(() => recognizedItem())
    const attempt = importPdf([pageOfLines(RECIPE_LINES)], ocr)
    const outcome = await attempt.run()
    expect(outcome.readVia).toBe('text')
    expect(ocr.pages).toEqual([])
    expect(attempt.readings).toEqual([{ readVia: 'text', count: 1, handwriting: NOT_NEEDED_SUMMARY }])
    expect(Object.keys(attempt.stages.durations())).toEqual(['extract_pdf', 'parse_text'])
  })

  it('treats a page with 19 readable characters as a scan and a page with 20 as text', async () => {
    const nineteen = pageOfLines(['a'.repeat(19)], 1)
    const twenty = pageOfLines(['a'.repeat(20)], 2)
    const ocr = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: TEXT_OF_RECIPE }))
    await importPdf([nineteen, twenty], ocr).run()
    expect(ocr.pages).toEqual([1])
  })

  it('does not count whitespace toward the 20 characters of a page', async () => {
    const ocr = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: TEXT_OF_RECIPE }))
    await importPdf([pageOfLines([`${'a'.repeat(10)}          ${'b'.repeat(9)}`])], ocr).run()
    expect(ocr.pages).toEqual([1])
  })

  it('recognises only the scan pages and merges every page in page order', async () => {
    const pages = [pageOfLines(TEXT_PAGE_LINES, 1), scanPage(2), pageOfLines(['Final tasting note for this recipe goes here.'], 3)]
    const ocr = recordingOcr(() => recognizedItem(), (pageNumber) => recognizedItem({ text: ['Instructions', 'Mix everything together and fry in a hot pan until golden brown.'].join('\n'), confidence: 70 + pageNumber }))
    const attempt = importPdf(pages, ocr)
    const outcome = await attempt.run()
    expect(ocr.pages).toEqual([2])
    expect(outcome.readVia).toBe('ocr')
    expect(outcome.draft.title).toBe('Pancakes')
    expect(outcome.draft.ingredients).toEqual(['2 cups flour', '2 eggs'])
    expect(outcome.draft.instructions[0]).toContain('Mix everything together')
    expect(attempt.readings).toEqual([{ readVia: 'ocr', count: 3, passes: 1, meanConfidence: 72, handwriting: UNAVAILABLE_SUMMARY }])
    expect(attempt.stages.durations()).toMatchObject({ render_pdf: 1, ocr: 1 })
  })

  it('puts a recognised page in its own position when scan pages come first', async () => {
    const pages = [scanPage(1), pageOfLines(['Instructions', 'Mix everything together and fry in a hot pan until golden brown.'], 2)]
    const ocr = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: TEXT_PAGE_LINES.join('\n') }))
    const outcome = await importPdf(pages, ocr).run()
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.title).toBe('Pancakes')
    expect(outcome.draft.ingredients).toEqual(['2 cups flour', '2 eggs'])
  })

  it('recognises 10 scan pages and refuses 11 before recognising any', async () => {
    const scans = (count: number) => Array.from({ length: count }, (_, index) => scanPage(index + 1))
    const ocr = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: TEXT_OF_RECIPE }))
    await importPdf(scans(10), ocr).run()
    expect(ocr.pages).toHaveLength(10)
    const refused = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: TEXT_OF_RECIPE }))
    const error = await failureOf(() => importPdf(scans(11), refused).run())
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('it has more than 10 scanned pages')
    expect(refused.pages).toEqual([])
  })

  it('counts only scan pages toward the 10: 25 text pages and 10 scan pages are fine', async () => {
    const pages = [...Array.from({ length: 25 }, (_, index) => pageOfLines(['This page has plenty of text on it already.'], index + 1)), ...Array.from({ length: 10 }, (_, index) => scanPage(26 + index))]
    const ocr = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: TEXT_OF_RECIPE }))
    await importPdf(pages, ocr).run()
    expect(ocr.pages).toEqual(Array.from({ length: 10 }, (_, index) => 26 + index))
  })

  it('reports a scan that recognises as nothing as IMPORT_OCR_NO_TEXT naming a PDF', async () => {
    const ocr = recordingOcr(() => recognizedItem(), () => recognizedItem({ text: '' }))
    const error = await failureOf(() => importPdf([scanPage(1), scanPage(2)], ocr).run())
    expect(error.code).toBe('IMPORT_OCR_NO_TEXT')
    expect(error.userMessage).toBe("Cookbook couldn't read any text in that PDF. Try a sharper, well-lit photo taken straight on.")
    expect(ocr.pages).toEqual([1, 2])
  })

  it('stops at the first page that fails to recognise', async () => {
    const ocr = recordingOcr(() => recognizedItem(), (pageNumber) => {
      if (pageNumber === 2) throw new AppError({ code: 'IMPORT_PDF_UNREADABLE', message: 'x', status: 422 })
      return recognizedItem({ text: TEXT_OF_RECIPE })
    })
    await expect(importPdf([scanPage(1), scanPage(2), scanPage(3)], ocr).run()).rejects.toBeInstanceOf(AppError)
    expect(ocr.pages).toEqual([1, 2])
  })

  it('rejects a non-PDF before extraction', async () => {
    let extracted = 0
    const stages = timer()
    const run = importRecipeFromPdf({ extractor: { extract: () => ((extracted += 1), Promise.resolve([])) }, ocr: recordingOcr(() => recognizedItem()), ...NO_HANDWRITING, stages, onRead: () => undefined })
    await expect(run(new TextEncoder().encode('hello'))).rejects.toMatchObject({ code: 'IMPORT_PDF_UNREADABLE' })
    expect(extracted).toBe(0)
  })
})
