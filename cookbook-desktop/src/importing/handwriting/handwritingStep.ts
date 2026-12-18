import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import { IMPORT_STAGES } from '../stageTimer'
import type { StageTimer } from '../stageTimer'
import { readableCharacterCount, usableCharacterCount } from '../text/outcomeFromReadText'
import type { HandwritingAvailability, HandwritingReader, PreparedImage } from './handwritingReader'
import { normalizeModelText } from './normalizeModelText'
import { OCR_LIMITS } from '../photos/ocrLimits'
import type { HandwritingSummary, RecognizedItem } from '../photos/ocrPort'
import { collapseRepeatedLines, isRepetitionLoop } from './repetitionLoop'

export interface HandwritingStepOptions {
  readonly reader: HandwritingReader
  readonly availability: HandwritingAvailability
  readonly stages: StageTimer
  /** The catalogue error for a reader that passed its deadline: the photo or PDF flavour of "it took too long to read". */
  readonly tooSlow: () => AppError
}

/** Decides per item whether tesseract's reading is poor enough to try the model, and keeps count for the import's summary. */
export interface HandwritingStep {
  /** The item with the model's text when the model read it better; the item as it came otherwise. prepare is called only when the model is used. */
  improve(item: RecognizedItem, prepare: () => Promise<PreparedImage>): Promise<RecognizedItem>
  summary(): HandwritingSummary
}

/** An item goes to the model when tesseract read it unsurely or read very little of it. */
export function needsHandwritingReader(item: RecognizedItem): boolean {
  return item.confidence < OCR_LIMITS.lowConfidenceBelow || readableCharacterCount(item.text) < OCR_LIMITS.fewReadableChars
}

function usableModelText(raw: string): string | null {
  if (isRepetitionLoop(raw)) return null
  const text = collapseRepeatedLines(normalizeModelText(raw))
  return usableCharacterCount(text) > 0 ? text : null
}

function isUnavailable(error: unknown): boolean {
  return error instanceof AppError && error.code === ERRORS.HANDWRITING_READER_UNAVAILABLE.code
}

function isTooSlow(error: unknown): boolean {
  return error instanceof AppError && error.code === ERRORS.HANDWRITING_READER_TOO_SLOW.code
}

export function createHandwritingStep(options: HandwritingStepOptions): HandwritingStep {
  const { reader, stages, tooSlow } = options
  let cannotRun = options.availability.kind === 'unavailable'
  let neededButCannotRun = false
  let pages = 0
  let kept = 0
  let durationMs = 0
  let skipped = 0

  const read = async (item: RecognizedItem, prepare: () => Promise<PreparedImage>): Promise<RecognizedItem> => {
    try {
      const result = await reader.read(await prepare())
      pages += 1
      durationMs += result.durationMs
      stages.add(IMPORT_STAGES.handwriting, result.durationMs)
      const text = usableModelText(result.text)
      if (text === null) return item
      kept += 1
      return { ...item, text }
    } catch (error: unknown) {
      if (isUnavailable(error)) {
        cannotRun = true
        neededButCannotRun = true
        return item
      }
      throw isTooSlow(error) ? tooSlow() : error
    }
  }

  return {
    async improve(item, prepare) {
      if (!needsHandwritingReader(item)) return item
      if (cannotRun) {
        neededButCannotRun = true
        return item
      }
      if (pages >= OCR_LIMITS.maxHandwritingItems) {
        skipped += 1
        return item
      }
      return read(item, prepare)
    },
    summary() {
      const reader = kept > 0 ? 'used' : pages > 0 ? 'tried' : neededButCannotRun ? 'unavailable' : 'not_needed'
      return { reader, pages, durationMs, skipped }
    },
  }
}
