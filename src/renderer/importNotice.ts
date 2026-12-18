import type { FileImportOutcome, ImportOutcome, PasteImportResult } from '../importing'

export type Imported = ImportOutcome | PasteImportResult | FileImportOutcome

export type ScanKind = 'a photo' | 'a scanned PDF'

const PROOFREAD_REQUEST = 'Check for misread words.'
const HANDWRITING_PROOFREAD_REQUEST = 'Check quantities and spelling.'
const HANDWRITING_UNAVAILABLE_NOTICE = "Handwriting reading isn't working on this computer."
const HANDWRITING_SKIPPED_NOTICE = 'Some pages were too many to read as handwriting.'

function readFromHandwriting(imported: Imported): boolean {
  return 'handwritingReader' in imported && imported.handwritingReader === 'used'
}

function originNotice(imported: Imported, scanKind: ScanKind | null): string | null {
  if (readFromHandwriting(imported)) return 'Read from handwriting'
  if ('readVia' in imported && imported.readVia === 'ocr' && scanKind !== null) return `Read from ${scanKind}`
  if (!('source' in imported)) return null
  return imported.source === 'text' ? 'Imported from copied text' : 'Imported from Send to Cookbook'
}

function proofreadRequest(imported: Imported): string {
  if (readFromHandwriting(imported)) return HANDWRITING_PROOFREAD_REQUEST
  return 'readVia' in imported && imported.readVia === 'ocr' ? PROOFREAD_REQUEST : ''
}

function handwritingWarnings(imported: Imported): string[] {
  if (!('handwritingReader' in imported)) return []
  return [
    ...(imported.handwritingReader === 'unavailable' ? [HANDWRITING_UNAVAILABLE_NOTICE] : []),
    ...(imported.handwritingSkipped === undefined ? [] : [HANDWRITING_SKIPPED_NOTICE]),
  ]
}

export function noticeFor(imported: Imported, scanKind: ScanKind | null): string | null {
  const origin = originNotice(imported, scanKind)
  const sentences = [proofreadRequest(imported), ...handwritingWarnings(imported)].filter((sentence) => sentence !== '')
  const tail = sentences.map((sentence) => ` ${sentence}`).join('')
  if (imported.kind === 'complete') return origin === null && tail === '' ? null : `${origin ?? 'Imported'}.${tail}`
  const missing = `the recipe is missing: ${imported.missing.join(', ')}. Add what is missing before saving.`
  return `${origin ?? 'Imported'}, but ${missing}${tail}`
}
