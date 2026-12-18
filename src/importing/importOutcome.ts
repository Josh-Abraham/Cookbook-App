import type { ImageId } from '../images'

/** A staged picture as the renderer sees it: an opaque token and a URL it can show. */
export interface StagedPicture {
  readonly token: ImageId
  readonly imageUrl: string
}

/** The picture step of a bookmarklet import: image is null when the page had none or it could not be used, in which case imageSkipped says it was tried. */
export interface DraftPicture {
  readonly image: StagedPicture | null
  readonly imageSkipped?: true
}

export interface RecipeDraft {
  readonly title: string
  readonly totalTime: string
  readonly yield: string
  readonly ingredients: readonly string[]
  readonly instructions: readonly string[]
  readonly notes: string
  readonly image?: StagedPicture | null
  readonly imageSkipped?: true
}

export type MissingField = 'title' | 'ingredients' | 'instructions'

export type ImportOutcome =
  | { readonly kind: 'complete'; readonly draft: RecipeDraft }
  | { readonly kind: 'partial'; readonly draft: RecipeDraft; readonly missing: ReadonlyArray<MissingField> }

/** Where an import's text came from, as logged: the bookmarklet, copied text, a PDF, or photos. */
export type ImportSource = 'clipboard' | 'text' | 'pdf' | 'photo'

export type PasteSource = Extract<ImportSource, 'clipboard' | 'text'>

/** A Paste import's outcome plus which path read it, so the editor can say so. */
export type PasteImportResult = ImportOutcome & { readonly source: PasteSource }

/** How a file import's text was obtained: read from the PDF's own text, or recognised from pixels. */
export type ReadVia = 'text' | 'ocr'

/** Whether the handwriting reader's text was kept for any page, was tried but every answer rejected, was not needed, or was needed but could not run. */
export type HandwritingReaderStatus = 'used' | 'tried' | 'not_needed' | 'unavailable'

/** A PDF or photo import's outcome plus how its text was read, so the editor can ask for a proofread. handwritingSkipped counts pages the import's budget left to tesseract. */
export type FileImportOutcome = ImportOutcome & {
  readonly readVia: ReadVia
  readonly handwritingReader: HandwritingReaderStatus
  readonly handwritingSkipped?: number
}
