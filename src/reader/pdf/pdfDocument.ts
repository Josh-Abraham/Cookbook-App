import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { DocumentInitParameters, PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api'
import type { PdfFailureKind } from '../../import/pdf/pdfPage'

const PDFJS_ERRORS_ONLY = 0

// pdf.js does not recognise an Electron utility process as Node, so it needs the in-thread worker path that it sets itself under plain Node.
GlobalWorkerOptions.workerSrc ||= './pdf.worker.mjs'

const DAMAGED_ERROR_NAMES: ReadonlySet<string> = new Set(['InvalidPDFException', 'MissingPDFException', 'FormatError'])

export interface PdfFailure {
  readonly failure: PdfFailureKind
  readonly errorName: string
}

export function pdfFailureOf(error: unknown): PdfFailure {
  const errorName = error instanceof Error ? error.name : 'NonError'
  const failure: PdfFailureKind =
    errorName === 'PasswordException' ? 'password' : DAMAGED_ERROR_NAMES.has(errorName) ? 'damaged' : 'unexpected'
  return { failure, errorName }
}

/** Opens the PDF, runs the work on it and always destroys the document, so callers never leak pdf.js state. */
export async function withPdfDocument<Result>(
  bytes: Uint8Array,
  extraOptions: Partial<DocumentInitParameters>,
  work: (document: PDFDocumentProxy) => Promise<Result>,
): Promise<Result> {
  // pdf.js transfers the buffer it is given to its worker, which would leave the caller's bytes empty for the next request.
  const loadingTask = getDocument({ data: bytes.slice(), enableXfa: false, disableFontFace: true, verbosity: PDFJS_ERRORS_ONLY, ...extraOptions })
  try {
    return await work(await loadingTask.promise)
  } finally {
    await loadingTask.destroy()
  }
}
