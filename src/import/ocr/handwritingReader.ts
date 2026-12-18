/** The page as the handwriting reader sees it: the PNG of the canvas recognition starts from (EXIF orientation applied, scaled for recognition), never turned by tesseract's rotation choice. */
export interface PreparedImage {
  readonly png: Uint8Array
}

export interface HandwritingRead {
  readonly text: string
  readonly durationMs: number
}

/**
 * Reads one prepared page with the local vision model. Fails with HANDWRITING_READER_UNAVAILABLE when the reader cannot run on this
 * computer, HANDWRITING_READER_TOO_SLOW when it passes its deadline, and INTERNAL_ERROR when it crashes.
 */
export interface HandwritingReader {
  read(image: PreparedImage): Promise<HandwritingRead>
}

export type UnavailableReason = 'unsupported_platform' | 'files_missing' | 'files_damaged'

/** Whether the reader shipped with the app passed its startup check. */
export type HandwritingAvailability =
  | { readonly kind: 'available' }
  | { readonly kind: 'unavailable'; readonly reason: UnavailableReason }
