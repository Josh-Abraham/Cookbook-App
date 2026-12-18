import { createCanvas } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { importRecipeFromPdf, importRecipeFromPhotos } from '../importing/importRecipe'
import type { OcrReader } from '../importing/photos/ocrPort'
import { errorOfFailure } from '../importing/pdf/pdfUnreadable'
import type { PdfTextExtractor } from '../importing/pdf/pdfTextExtractor'
import { createStageTimer } from '../importing/stageTimer'
import { errorOfImageFailure } from '../importing/photos/imageUnreadable'
import { NO_HANDWRITING, readerOfFiles, readImageFixture, tinyBmpBytes, UNUSED_PREPARATION } from '../testSupport/imageSupport'
import { readPdfFixture } from '../testSupport/pdfSupport'
import { extractPdfText } from './pdf/extractPdfText'
import { renderPdfPage } from './pdf/renderPdfPage'
import { recognizeImage, recognizePdfPage } from './recognizeItem'

const SLOW = 90_000

const realOcr: OcrReader = {
  ...UNUSED_PREPARATION,
  async recognizeImage(bytes) {
    const reply = await recognizeImage(bytes)
    if (!reply.ok) throw errorOfImageFailure(reply.failure, reply.errorName)
    return reply.item
  },
  async recognizePdfPage(bytes, pageNumber) {
    const reply = await recognizePdfPage(bytes, pageNumber)
    if (!reply.ok) throw errorOfFailure(reply.failure, reply.errorName)
    return reply.item
  },
}

const realExtractor: PdfTextExtractor = {
  async extract(bytes) {
    const result = await extractPdfText(bytes)
    if (!result.ok) throw errorOfFailure(result.failure, result.errorName)
    return result.pages
  },
}

let tick = 0
const timer = () => createStageTimer(() => (tick += 1))

async function photosOutcome(...names: string[]) {
  const reader = readerOfFiles(Object.fromEntries(names.map((name) => [`/p/${name}`, readImageFixture(name)])))
  return importRecipeFromPhotos({ fileReader: reader, ocr: realOcr, ...NO_HANDWRITING, stages: timer(), onRead: () => undefined })(names.map((name) => ({ path: `/p/${name}` })))
}

function pdfOutcome(name: string) {
  return importRecipeFromPdf({ extractor: realExtractor, ocr: realOcr, ...NO_HANDWRITING, stages: timer(), onRead: () => undefined })(readPdfFixture(name))
}

function recipeWords(outcome: Awaited<ReturnType<typeof photosOutcome>>): string {
  return [outcome.draft.title, ...outcome.draft.ingredients, ...outcome.draft.instructions].join(' ').toLowerCase()
}

describe('real recognition of the committed photos', () => {
  it('reads the clean PNG: title, an ingredient and a step, as a complete recipe via ocr', async () => {
    const outcome = await photosOutcome('clean.png')
    expect(outcome.kind).toBe('complete')
    expect(outcome.readVia).toBe('ocr')
    expect(outcome.draft.title.toLowerCase()).toContain('butter chicken')
    expect(recipeWords(outcome)).toContain('yoghurt')
    expect(recipeWords(outcome)).toContain('refrigerate')
  }, SLOW)

  it('reads the JPEG with EXIF orientation 6 upright, without needing a rotation retry', async () => {
    const reply = await recognizeImage(readImageFixture('exif-rotated.jpg'))
    if (!reply.ok) throw new Error(`recognition failed: ${reply.failure}`)
    expect(reply.item.passes).toBe(1)
    expect(reply.item.text.toLowerCase()).toContain('butter chicken')
    expect(reply.item.text.toLowerCase()).toContain('yoghurt')
    const outcome = await photosOutcome('exif-rotated.jpg')
    expect(outcome.kind).toBe('complete')
    expect(outcome.draft.title.toLowerCase()).toContain('butter chicken')
  }, SLOW)

  it('reads a 600 px photo by scaling it up', async () => {
    const reply = await recognizeImage(readImageFixture('tiny.png'))
    if (!reply.ok) throw new Error(`recognition failed: ${reply.failure}`)
    expect(reply.item.text.toLowerCase()).toContain('butter')
  }, SLOW)

  it('reads a blank photo as nothing after trying the other orientations, and the import says there is no text', async () => {
    const reply = await recognizeImage(readImageFixture('blank.png'))
    if (!reply.ok) throw new Error(`recognition failed: ${reply.failure}`)
    expect(reply.item.passes).toBeGreaterThanOrEqual(4)
    expect(reply.item.passes).toBeLessThanOrEqual(5)
    await expect(photosOutcome('blank.png')).rejects.toMatchObject({ code: 'IMPORT_OCR_NO_TEXT' })
  }, SLOW)

  it('decodes a BMP and a WebP, the other accepted formats', async () => {
    const white = createCanvas(40, 40)
    const context = white.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 40, 40)
    for (const bytes of [tinyBmpBytes(), new Uint8Array(white.toBuffer('image/webp'))]) {
      const reply = await recognizeImage(bytes)
      expect(reply.ok).toBe(true)
    }
  }, SLOW)
})

describe('real decode failures', () => {
  it('reports a PNG with a valid header and a corrupt body as undecodable, not unexpected', async () => {
    const real = readImageFixture('clean.png')
    const corrupt = Uint8Array.from([...real.subarray(0, 40), ...new Uint8Array(500).fill(0x41)])
    const reply = await recognizeImage(corrupt)
    expect(reply).toMatchObject({ ok: false, failure: 'undecodable' })
    await expect(realOcr.recognizeImage(corrupt)).rejects.toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
  })

  it('reports bytes that are not an image at all as undecodable', async () => {
    expect(await recognizeImage(new TextEncoder().encode('not an image'))).toMatchObject({ ok: false, failure: 'undecodable' })
  })

  it('turns a corrupt body behind a good header into the "not a photo" reason through the whole import', async () => {
    const real = readImageFixture('clean.png')
    const corrupt = Uint8Array.from([...real.subarray(0, 40), ...new Uint8Array(500).fill(0x41)])
    const reader = readerOfFiles({ '/p/a.png': corrupt })
    const attempt = importRecipeFromPhotos({ fileReader: reader, ocr: realOcr, ...NO_HANDWRITING, stages: timer(), onRead: () => undefined })([{ path: '/p/a.png' }])
    await expect(attempt).rejects.toBeInstanceOf(AppError)
    await expect(attempt).rejects.toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE', message: expect.stringContaining('not a photo Cookbook can read') })
  })
})

describe('real recognition of scanned PDFs', () => {
  it('reads a one-page scan into the whole recipe, via ocr', async () => {
    const outcome = await pdfOutcome('image-only.pdf')
    expect(outcome.readVia).toBe('ocr')
    expect(outcome.draft.title.toLowerCase()).toContain('butter chicken')
    expect(outcome.draft.ingredients.length).toBeGreaterThan(2)
  }, SLOW)

  it('reads both pages of a two-page scan, merged in page order into one recipe', async () => {
    const outcome = await pdfOutcome('scanned-two-page.pdf')
    expect(outcome.readVia).toBe('ocr')
    expect(outcome.draft.title.toLowerCase()).toContain('butter chicken')
    expect(recipeWords(outcome)).toContain('yoghurt')
    expect(recipeWords(outcome)).toContain('refrigerate')
  }, SLOW)

  it('renders a Letter page at about 300 DPI with the long edge within 4000 px', async () => {
    const render = await renderPdfPage(readPdfFixture('scanned-two-page.pdf'), 2)
    if (!render.ok) throw new Error(`render failed: ${render.failure}`)
    expect(Math.max(render.canvas.width, render.canvas.height)).toBeLessThanOrEqual(4000)
    expect(render.canvas.height).toBeGreaterThanOrEqual(3200)
  }, SLOW)

  it('reports a page number that does not exist as a failure, not a hang', async () => {
    const reply = await recognizePdfPage(readPdfFixture('scanned-two-page.pdf'), 99)
    expect(reply.ok).toBe(false)
  }, SLOW)
})
