/** One run of text as pdf.js reports it. y grows downward from the top of the page; fontSize is the glyph height. */
export interface PdfTextItem {
  readonly text: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly fontSize: number
}

export interface PdfPage {
  readonly pageNumber: number
  readonly width: number
  readonly height: number
  /** The share of the page area painted by images, 0 to 1. */
  readonly imageCoverage: number
  readonly items: ReadonlyArray<PdfTextItem>
}

export type PdfFailureKind = 'password' | 'damaged' | 'too_many_pages' | 'unexpected'

/** What extraction reports; plain data so it can cross the utility-process boundary. */
export type PdfExtractionResult =
  | { readonly ok: true; readonly pages: ReadonlyArray<PdfPage> }
  | { readonly ok: false; readonly failure: PdfFailureKind; readonly errorName?: string }
