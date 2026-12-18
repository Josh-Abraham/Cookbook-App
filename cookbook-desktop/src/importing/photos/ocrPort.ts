import type { HandwritingReaderStatus, ReadVia } from '../importOutcome'
import type { PreparedImage } from '../handwriting/handwritingReader'

/** One image or page after recognition. prepareMs is the time spent decoding the image or rendering the page; ocrMs the time recognising it. */
export interface RecognizedItem {
  readonly text: string
  readonly confidence: number
  readonly passes: number
  readonly prepareMs: number
  readonly ocrMs: number
}

/** Recognises text in pixels, one item at a time; fails with a catalogue error when the item cannot be read. */
export interface OcrReader {
  recognizeImage(bytes: Uint8Array): Promise<RecognizedItem>
  recognizePdfPage(bytes: Uint8Array, pageNumber: number): Promise<RecognizedItem>
  /** The canvas recognition starts from, as a PNG for the handwriting reader. */
  prepareImage(bytes: Uint8Array): Promise<PreparedImage>
  preparePdfPage(bytes: Uint8Array, pageNumber: number): Promise<PreparedImage>
}

/** What the handwriting reader did during one file import. */
export interface HandwritingSummary {
  readonly reader: HandwritingReaderStatus
  /** Pages sent to the model. */
  readonly pages: number
  readonly durationMs: number
  /** Low-confidence pages left with tesseract's text because the import's budget was spent. */
  readonly skipped: number
}

/** What a file import logs about how it read the text; passes and confidence exist only when text was recognised from pixels. */
export interface ReadingSummary {
  readonly readVia: ReadVia
  /** Photos or PDF pages in the file(s). */
  readonly count: number
  readonly handwriting: HandwritingSummary
  readonly passes?: number
  readonly meanConfidence?: number
}

export function summarizeReading(recognized: ReadonlyArray<RecognizedItem>, count: number, handwriting: HandwritingSummary): ReadingSummary {
  if (recognized.length === 0) return { readVia: 'text', count, handwriting }
  const passes = recognized.reduce((total, item) => total + item.passes, 0)
  const meanConfidence = Math.round(recognized.reduce((total, item) => total + item.confidence, 0) / recognized.length)
  return { readVia: 'ocr', count, handwriting, passes, meanConfidence }
}
