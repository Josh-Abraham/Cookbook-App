import type { FileImportResult, Result } from '../../ipc/contract'
import type { RecipeDraft } from '../../importing'
import { noticeFor } from '../importNotice'
import type { Imported, ScanKind } from '../importNotice'
import { describeError } from '../shared/describeError'

export type ReadingSource = 'pdf' | 'photos' | 'paste'

export type ReadingEnd =
  | { readonly kind: 'imported'; readonly draft: RecipeDraft; readonly notice: string | null }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly text: string }

interface ReadingWording {
  readonly title: string
  readonly step: string
  readonly slow: boolean
}

const WORDING: Readonly<Record<ReadingSource, ReadingWording>> = {
  pdf: { title: 'Reading your PDF…', step: 'Reading the pages. Scanned pages are read with text recognition.', slow: true },
  photos: { title: 'Reading your photos…', step: 'Reading the words in each photo.', slow: true },
  paste: { title: 'Reading what you pasted…', step: 'Finding the recipe in what you copied.', slow: false },
}

export function readingWording(source: ReadingSource): ReadingWording {
  return WORDING[source]
}

function endOfImport(imported: Imported, scanKind: ScanKind | null): ReadingEnd {
  return { kind: 'imported', draft: imported.draft, notice: noticeFor(imported, scanKind) }
}

function endOfFile(result: Result<FileImportResult>, scanKind: ScanKind): ReadingEnd {
  if (!result.ok) return { kind: 'failed', text: describeError(result.error) }
  return result.value.kind === 'imported' ? endOfImport(result.value.outcome, scanKind) : { kind: 'cancelled' }
}

/** Runs the import for a source and says how it ended; a cancelled file dialog is not a failure. */
export async function readRecipe(source: ReadingSource): Promise<ReadingEnd> {
  switch (source) {
    case 'pdf':
      return endOfFile(await window.api.recipes.importFromPdf(), 'a scanned PDF')
    case 'photos':
      return endOfFile(await window.api.recipes.importFromPhotos(), 'a photo')
    case 'paste': {
      const result = await window.api.recipes.importFromClipboard()
      return result.ok ? endOfImport(result.value, null) : { kind: 'failed', text: describeError(result.error) }
    }
  }
}
