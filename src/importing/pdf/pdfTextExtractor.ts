import type { PdfPage } from './pdfPage'

/** Reads the positioned text of every page; fails with a catalogue error when the PDF cannot be read. */
export interface PdfTextExtractor {
  extract(bytes: Uint8Array): Promise<ReadonlyArray<PdfPage>>
}
