import { OCR_LIMITS } from '../photos/ocrLimits'
import { readableCharacterCount } from '../text/outcomeFromReadText'
import type { PdfPage } from './pdfPage'
import { pagesToText } from './readingOrder'

/** A page worth reading from pixels: almost no text layer, or a text layer that is short and sits on a page that is mostly image (a scan with a stamp). */
export function isScanCandidate(page: PdfPage): boolean {
  const readable = readableCharacterCount(pagesToText([page]))
  if (readable < OCR_LIMITS.scanPageMaxReadableChars) return true
  return page.imageCoverage >= OCR_LIMITS.scanImageCoverage && readable < OCR_LIMITS.fewReadableChars
}
