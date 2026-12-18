import type { FileImportOutcome, ImportOutcome, PasteImportResult, PasteSource } from './importOutcome'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { extractRecipe } from './clipboard/extractRecipeDraft'
import { withPicture } from './pictures/importPicture'
import type { PictureStep } from './pictures/importPicture'
import { assertUsableClipboardText, parseClipboardPayload } from './clipboard/parseClipboardPayload'
import type { PickedFile } from './files/filePicker'
import type { FileReader } from './files/fileReader'
import { sortByNaturalName } from './files/naturalOrder'
import { createHandwritingStep } from './handwriting/handwritingStep'
import type { HandwritingStep } from './handwriting/handwritingStep'
import type { HandwritingAvailability, HandwritingReader } from './handwriting/handwritingReader'
import { IMAGE_REASONS, errorOfImageFileFailure, imageUnreadable } from './photos/imageUnreadable'
import { OCR_LIMITS } from './photos/ocrLimits'
import { summarizeReading } from './photos/ocrPort'
import type { OcrReader, ReadingSummary, RecognizedItem } from './photos/ocrPort'
import { assertImportablePhoto } from './photos/photoCheck'
import { pagesToText } from './pdf/readingOrder'
import { isScanCandidate } from './pdf/scanPage'
import type { PdfPage } from './pdf/pdfPage'
import type { PdfTextExtractor } from './pdf/pdfTextExtractor'
import { pdfUnreadable, UNREADABLE_REASONS } from './pdf/pdfUnreadable'
import { PAGE_BREAK } from './text/plainText'
import { parseRecipeText } from './text/parseRecipeText'
import { outcomeFromReadText, readableCharacterCount, usableCharacterCount } from './text/outcomeFromReadText'
import { IMPORT_STAGES } from './stageTimer'
import type { ImportStage, StageTimer } from './stageTimer'

export interface ClipboardImportDependencies {
  readonly stages: StageTimer
  readonly picture: PictureStep
}

/** Turns the bookmarklet's clipboard text into a draft, picture included. Never writes to the database. */
export function importRecipeFromClipboard(dependencies: ClipboardImportDependencies): (text: string) => Promise<ImportOutcome> {
  const { stages, picture } = dependencies
  return async (text) => {
    const { blocks, pageText } = stages.time(IMPORT_STAGES.parseClipboard, () => parseClipboardPayload(text))
    const extracted = stages.time(IMPORT_STAGES.extract, () => extractRecipe(blocks, pageText))
    if (extracted === null) throw new AppError(ERRORS.IMPORT_NO_RECIPE_FOUND)
    return withPicture(extracted.outcome, await picture(extracted.imageUrl))
  }
}

export interface TextImportDependencies {
  readonly stages: StageTimer
}

/** Turns plain recipe text into a draft; IMPORT_TEXT_NO_RECIPE when it holds neither ingredients nor steps. Never writes to the database. */
export function importRecipeFromText(dependencies: TextImportDependencies): (text: string) => ImportOutcome {
  const { stages } = dependencies
  return (text) => {
    const outcome = stages.time(IMPORT_STAGES.parseText, () => parseRecipeText(text))
    if (outcome === null) throw new AppError(ERRORS.IMPORT_TEXT_NO_RECIPE)
    return outcome
  }
}

export interface PasteImportDependencies {
  readonly stages: StageTimer
  readonly picture: PictureStep
  /** Called once the text is routed, before the path's own work, so a failure is attributed to the right source. */
  readonly onRouted: (source: PasteSource) => void
}

function isStructuredPayload(text: string): boolean {
  const start = text.trimStart()[0]
  return start === '[' || start === '{'
}

/** Paste: text starting with [ or { is a Send to Cookbook payload; anything else is read as recipe text. */
export function importRecipeFromPaste(dependencies: PasteImportDependencies): (text: string) => Promise<PasteImportResult> {
  const { stages, picture, onRouted } = dependencies
  return async (text) => {
    stages.time(IMPORT_STAGES.parseClipboard, () => assertUsableClipboardText(text))
    if (isStructuredPayload(text)) {
      onRouted('clipboard')
      return { ...(await importRecipeFromClipboard({ stages, picture })(text)), source: 'clipboard' }
    }
    onRouted('text')
    return { ...importRecipeFromText({ stages })(text), source: 'text' }
  }
}

export interface FileImportDependencies {
  readonly ocr: OcrReader
  readonly handwriting: HandwritingReader
  readonly handwritingAvailability: HandwritingAvailability
  readonly stages: StageTimer
  /** Called once the text is read, so the import's log line can say how. */
  readonly onRead: (reading: ReadingSummary) => void
}

export interface PdfImportDependencies extends FileImportDependencies {
  readonly extractor: PdfTextExtractor
}

export interface PhotoImportDependencies extends FileImportDependencies {
  readonly fileReader: FileReader
}

const PDF_HEADER = '%PDF-'
const HEADER_SEARCH_BYTES = 1024

function hasPdfHeader(bytes: Uint8Array): boolean {
  return new TextDecoder('latin1').decode(bytes.subarray(0, HEADER_SEARCH_BYTES)).includes(PDF_HEADER)
}

function handwritingStepOf(dependencies: FileImportDependencies, tooSlow: () => AppError): HandwritingStep {
  return createHandwritingStep({
    reader: dependencies.handwriting,
    availability: dependencies.handwritingAvailability,
    stages: dependencies.stages,
    tooSlow,
  })
}

function handwritingFields(step: HandwritingStep): Pick<FileImportOutcome, 'handwritingReader' | 'handwritingSkipped'> {
  const { reader, skipped } = step.summary()
  return { handwritingReader: reader, ...(skipped > 0 ? { handwritingSkipped: skipped } : {}) }
}

function textOfPage(page: PdfPage, recognized: RecognizedItem | undefined): string {
  const layer = pagesToText([page])
  if (recognized === undefined) return layer
  return usableCharacterCount(recognized.text) > readableCharacterCount(layer) ? recognized.text : layer
}

function recordRecognition(stages: StageTimer, prepareStage: ImportStage, item: RecognizedItem): void {
  stages.add(prepareStage, item.prepareMs)
  stages.add(IMPORT_STAGES.ocr, item.ocrMs)
}

/**
 * Reads a PDF's bytes into a draft. Rejects non-PDFs before extraction. Scan pages (almost no text, or a short text layer on a mostly-image
 * page) alone are rendered and recognised, and a page the model reads better keeps the model's text; every page's text is merged in page
 * order. Imports run one at a time (the single-flight guard).
 */
export function importRecipeFromPdf(dependencies: PdfImportDependencies): (bytes: Uint8Array) => Promise<FileImportOutcome> {
  const { extractor, ocr, stages, onRead } = dependencies
  return async (bytes) => {
    if (!hasPdfHeader(bytes)) throw pdfUnreadable(UNREADABLE_REASONS.damaged)
    const pages = await stages.timeAsync(IMPORT_STAGES.extractPdf, () => extractor.extract(bytes))
    const scanPages = pages.filter(isScanCandidate)
    if (scanPages.length > OCR_LIMITS.maxScanPages) throw pdfUnreadable(UNREADABLE_REASONS.tooManyScanPages)
    const handwriting = handwritingStepOf(dependencies, () => pdfUnreadable(UNREADABLE_REASONS.tooSlow))
    const recognized = new Map<number, RecognizedItem>()
    for (const page of scanPages) {
      const tesseractItem = await ocr.recognizePdfPage(bytes, page.pageNumber)
      recordRecognition(stages, IMPORT_STAGES.renderPdf, tesseractItem)
      recognized.set(page.pageNumber, await handwriting.improve(tesseractItem, () => ocr.preparePdfPage(bytes, page.pageNumber)))
    }
    const reading = summarizeReading([...recognized.values()], pages.length, handwriting.summary())
    onRead(reading)
    const text = pages.map((page) => textOfPage(page, recognized.get(page.pageNumber))).join(PAGE_BREAK)
    const outcome = stages.time(IMPORT_STAGES.parseText, () => outcomeFromReadText(text, 'PDF'))
    return { ...outcome, readVia: reading.readVia, ...handwritingFields(handwriting) }
  }
}

/**
 * Reads one to ten photos into a draft. Photos are read in natural file-name order (IMG_2 before IMG_10), not the order the dialog
 * returned them, and one at a time: read, checked by header, sent to the reader, recognised. Imports run one at a time (the single-flight guard).
 */
export function importRecipeFromPhotos(dependencies: PhotoImportDependencies): (files: ReadonlyArray<PickedFile>) => Promise<FileImportOutcome> {
  const { fileReader, ocr, stages, onRead } = dependencies
  return async (files) => {
    if (files.length > OCR_LIMITS.maxImages) throw imageUnreadable(IMAGE_REASONS.tooMany)
    const handwriting = handwritingStepOf(dependencies, () => imageUnreadable(IMAGE_REASONS.tooSlow))
    const recognized: RecognizedItem[] = []
    for (const file of sortByNaturalName(files)) {
      const read = await stages.timeAsync(IMPORT_STAGES.readFile, () => fileReader.read(file, OCR_LIMITS.maxImageBytes))
      if (!read.ok) throw errorOfImageFileFailure(read)
      assertImportablePhoto(read.bytes)
      const tesseractItem = await ocr.recognizeImage(read.bytes)
      recordRecognition(stages, IMPORT_STAGES.decodeImage, tesseractItem)
      recognized.push(await handwriting.improve(tesseractItem, () => ocr.prepareImage(read.bytes)))
    }
    onRead(summarizeReading(recognized, files.length, handwriting.summary()))
    const text = recognized.map((item) => item.text).join(PAGE_BREAK)
    const outcome = stages.time(IMPORT_STAGES.parseText, () => outcomeFromReadText(text, files.length === 1 ? 'photo' : 'photos'))
    return { ...outcome, readVia: 'ocr', ...handwritingFields(handwriting) }
  }
}
