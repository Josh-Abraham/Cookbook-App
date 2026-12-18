import type { ImportOutcome } from '../../domain/importOutcome'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import { parseCleanedLines } from './parseRecipeText'
import { noiseFreeLines } from './recipeNoise'
import { LIMITS } from './ruleTables'

/** What the user handed over, worded for the "couldn't read any text" message. */
export type ReadThing = 'photo' | 'photos' | 'PDF'

const THING_PHRASES: Readonly<Record<ReadThing, string>> = { photo: 'that photo', photos: 'those photos', PDF: 'that PDF' }

export function readableCharacterCount(text: string): number {
  return text.replace(/\s/g, '').length
}

/** Readable characters that remain after the tail's noise removal. */
export function usableCharacterCount(text: string): number {
  return readableCharacterCount(noiseFreeLines(text).join(''))
}

/** The one tail of every file import: noise removal, the readable-text threshold, then the recipe parser. Text is pages joined by form feeds. */
export function outcomeFromReadText(text: string, thing: ReadThing): ImportOutcome {
  const lines = noiseFreeLines(text)
  if (readableCharacterCount(lines.join('')) < LIMITS.minReadableChars) throw new AppError(ERRORS.IMPORT_OCR_NO_TEXT, { params: { thing: THING_PHRASES[thing] } })
  const outcome = parseCleanedLines(lines)
  if (outcome === null) throw new AppError(ERRORS.IMPORT_TEXT_NO_RECIPE)
  return outcome
}
