import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkReaderAvailable } from '../importing/handwriting/readerAvailability'
import { locateReader } from '../importing/handwriting/readerLocation'
import { createLlamaHandwritingReader, handwritingThreads } from '../importing/handwriting/llamaHandwritingReader'
import type { HandwritingProcess } from '../importing/handwriting/llamaHandwritingReader'
import { importRecipeFromPdf, importRecipeFromPhotos } from '../importing/importRecipe'
import type { OcrReader } from '../importing/photos/ocrPort'
import { errorOfImageFailure } from '../importing/photos/imageUnreadable'
import { errorOfFailure } from '../importing/pdf/pdfUnreadable'
import type { PdfTextExtractor } from '../importing/pdf/pdfTextExtractor'
import { createStageTimer } from '../importing/stageTimer'
import { capturingLogger } from '../testSupport/fixtures'
import { readerOfFiles, readImageFixture } from '../testSupport/imageSupport'
import { readPdfFixture } from '../testSupport/pdfSupport'
import { extractPdfText } from './pdf/extractPdfText'
import { prepareImage, preparePdfPage } from './preparePage'
import { recognizeImage, recognizePdfPage } from './recognizeItem'

const PROJECT_ROOT = join(import.meta.dirname, '..', '..')
const SLOW = 240_000

const location = locateReader({ isPackaged: false, resourcesPath: '', projectRoot: PROJECT_ROOT, platform: process.platform, arch: process.arch })
const availability = await checkReaderAvailable(location)
const available = availability.kind === 'available'
if (!available) console.log(`skipped real handwriting tests: the reader is not usable here (${availability.kind === 'unavailable' ? availability.reason : ''}); run npm run reader:fetch`)

const realOcr: OcrReader = {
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
  async prepareImage(bytes) {
    const reply = await prepareImage(bytes)
    if (!reply.ok) throw errorOfImageFailure(reply.failure, reply.errorName)
    return { png: reply.bytes }
  },
  async preparePdfPage(bytes, pageNumber) {
    const reply = await preparePdfPage(bytes, pageNumber)
    if (!reply.ok) throw errorOfFailure(reply.failure, reply.errorName)
    return { png: reply.bytes }
  },
}

const realExtractor: PdfTextExtractor = {
  async extract(bytes) {
    const result = await extractPdfText(bytes)
    if (!result.ok) throw errorOfFailure(result.failure, result.errorName)
    return result.pages
  },
}

let tmpRoot: string
let reader: HandwritingProcess
let readerLogger: ReturnType<typeof capturingLogger>

function importPdf(name: string) {
  let tick = 0
  const readings: unknown[] = []
  const attempt = importRecipeFromPdf({
    extractor: realExtractor,
    ocr: realOcr,
    handwriting: reader,
    handwritingAvailability: availability,
    stages: createStageTimer(() => (tick += 1)),
    onRead: (reading) => readings.push(reading),
  })(readPdfFixture(name))
  return { attempt, readings }
}

describe.skipIf(!available)('the real GLM-OCR reader on the user PDFs', () => {
  beforeAll(async () => {
    if (location === null) return
    tmpRoot = await mkdtemp(join(tmpdir(), 'real-handwriting-'))
    readerLogger = capturingLogger()
    reader = createLlamaHandwritingReader({
      command: location.executable,
      leadingArgs: [],
      readerFolder: location.folder,
      tmpRoot,
      deadlineMs: 180_000,
      threads: handwritingThreads(availableParallelism()),
      platform: process.platform,
      environment: process.env,
      logger: readerLogger,
    })
  })

  afterAll(async () => {
    reader.shutdown()
    await rm(tmpRoot, { recursive: true, force: true })
  })

  it('reads the handwritten PDF: the first recipe is Cheese Sambuso with its flour, oil and oven temperature', async () => {
    const { attempt, readings } = importPdf('handwritten/cheese-samosa-and-kaka.pdf')
    const outcome = await attempt
    expect(outcome).toMatchObject({ readVia: 'ocr', handwritingReader: 'used' })
    expect(outcome.draft.title).toMatch(/cheese\s+sambuso/i)
    expect(outcome.draft.ingredients.join('\n')).toMatch(/4 cups flour/i)
    expect(outcome.draft.ingredients.join('\n')).toMatch(/(½|1\/2) cup oil/i)
    expect(outcome.draft.instructions.join('\n')).toContain('375°')
    expect(readings).toHaveLength(1)
  }, SLOW)

  it('reads the printed page with handwritten notes by OCR even though it has a short text layer', async () => {
    const { attempt } = importPdf('handwritten/chocolate-chip-cookies.pdf')
    const outcome = await attempt
    expect(outcome).toMatchObject({ readVia: 'ocr', handwritingReader: 'used' })
    expect(outcome.draft.title).toMatch(/chocolate\s+chip/i)
    expect(outcome.draft.ingredients.length).toBeGreaterThan(3)
    expect(outcome.draft.instructions.length).toBeGreaterThan(0)
  }, SLOW)

  it('reads the same handwritten page when it arrives as a photo', async () => {
    const png = await preparePdfPage(readPdfFixture('handwritten/cheese-samosa-and-kaka.pdf'), 1)
    if (!png.ok) throw new Error(`render failed: ${png.failure}`)
    let tick = 0
    const outcome = await importRecipeFromPhotos({
      fileReader: readerOfFiles({ '/p/IMG_1.png': png.bytes }),
      ocr: realOcr,
      handwriting: reader,
      handwritingAvailability: availability,
      stages: createStageTimer(() => (tick += 1)),
      onRead: () => undefined,
    })([{ path: '/p/IMG_1.png' }])
    expect(outcome).toMatchObject({ readVia: 'ocr', handwritingReader: 'used' })
    expect(outcome.draft.title).toMatch(/cheese\s+sambuso/i)
    expect(outcome.draft.instructions.join('\n')).toContain('375°')
  }, SLOW)

  it('leaves no temp folder behind and logs nothing about paths or text', async () => {
    expect(await readdir(tmpRoot)).toEqual([])
    expect(JSON.stringify(readerLogger.entries)).not.toMatch(/real-handwriting|Sambuso|flour/i)
  })

  it('reads a clean printed photo from its prepared canvas', async () => {
    const result = await reader.read(await realOcr.prepareImage(readImageFixture('clean.png')))
    expect(result.text.toLowerCase()).toContain('butter chicken')
    expect(result.durationMs).toBeGreaterThan(0)
  }, SLOW)

  it('still says there is no text in a blank photo after the model has looked at it', async () => {
    let tick = 0
    const attempt = importRecipeFromPhotos({
      fileReader: readerOfFiles({ '/p/IMG_1.png': readImageFixture('blank.png') }),
      ocr: realOcr,
      handwriting: reader,
      handwritingAvailability: availability,
      stages: createStageTimer(() => (tick += 1)),
      onRead: () => undefined,
    })([{ path: '/p/IMG_1.png' }])
    await expect(attempt).rejects.toMatchObject({ code: 'IMPORT_OCR_NO_TEXT' })
  }, SLOW)
})
