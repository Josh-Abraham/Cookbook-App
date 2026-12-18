import { ERRORS } from '../../errors/catalogue'
import type { AppError } from '../../errors/appError'
import type { FileReadResult } from '../files/fileReader'
import { assertNever } from '../files/assertNever'
import { errorOfFileFailure, unexpectedFailure, unreadableBuilder } from '../files/unreadable'
import { OCR_LIMITS } from '../ocr/ocrLimits'
import { PDF_LIMITS } from './pdfLimits'
import type { PdfFailureKind } from './pdfPage'

export const UNREADABLE_REASONS = {
  password: 'it is password-protected',
  damaged: 'it is damaged or is not a PDF',
  tooManyPages: `it has more than ${PDF_LIMITS.maxPages} pages`,
  tooManyScanPages: `it has more than ${OCR_LIMITS.maxScanPages} scanned pages`,
  tooSlow: 'it took too long to read',
  stopped: 'the PDF reader stopped unexpectedly',
} as const

/** IMPORT_PDF_UNREADABLE with a reason the user can read. The cause may hold an error code, never a path. */
export const pdfUnreadable = unreadableBuilder(ERRORS.IMPORT_PDF_UNREADABLE)

/** The catalogue error for a PDF file that could not be read from disk. */
export function errorOfPdfFileFailure(failed: Extract<FileReadResult, { ok: false }>): AppError {
  return errorOfFileFailure(pdfUnreadable, failed, PDF_LIMITS.maxBytes)
}

/** Translates what extraction reported into the catalogue error; an unexpected failure is a bug and becomes INTERNAL_ERROR. */
export function errorOfFailure(failure: PdfFailureKind, errorName: string | undefined): AppError {
  const cause = { errorName: errorName ?? 'unknown' }
  switch (failure) {
    case 'password':
      return pdfUnreadable(UNREADABLE_REASONS.password, cause)
    case 'damaged':
      return pdfUnreadable(UNREADABLE_REASONS.damaged, cause)
    case 'too_many_pages':
      return pdfUnreadable(UNREADABLE_REASONS.tooManyPages)
    case 'unexpected':
      return unexpectedFailure(errorName)
    default:
      return assertNever('PDF failure', failure)
  }
}
