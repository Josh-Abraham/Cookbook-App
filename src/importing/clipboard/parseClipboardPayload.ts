import { z } from 'zod'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import { SNIPPET_LIMITS } from './structuredDataSnippet'

const payloadSchema = z.array(z.string())

function invalid(reason: string, cause?: unknown): AppError {
  return new AppError(ERRORS.IMPORT_CLIPBOARD_INVALID, { params: { reason }, cause })
}

/** Rejects pasted text that is over 2,000,000 characters or blank, whichever way it will be read. */
export function assertUsableClipboardText(text: string): void {
  if (text.length > SNIPPET_LIMITS.maxPayloadChars) throw invalid('too large')
  if (text.trim() === '') throw invalid('empty')
}

/** Reads the bookmarklet's clipboard text: a JSON array of JSON-LD block strings, at most 2,000,000 characters. */
export function parseClipboardPayload(text: string): readonly string[] {
  assertUsableClipboardText(text)
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error: unknown) {
    throw invalid('not JSON', error)
  }
  const parsed = payloadSchema.safeParse(json)
  if (!parsed.success) throw invalid('wrong shape', parsed.error)
  return parsed.data
}
