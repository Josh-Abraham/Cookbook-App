import { z } from 'zod'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import { SNIPPET_LIMITS } from './structuredDataSnippet'

/** What the bookmarklet copied: the recipe JSON-LD blocks and the page's visible text ("" for an older bookmarklet). */
export interface ClipboardPayload {
  readonly blocks: readonly string[]
  readonly pageText: string
}

const payloadSchema = z.union([
  z.array(z.string()).transform((blocks): ClipboardPayload => ({ blocks, pageText: '' })),
  z.object({ blocks: z.array(z.string()), pageText: z.string() }),
])

function invalid(reason: string, cause?: unknown): AppError {
  return new AppError(ERRORS.IMPORT_CLIPBOARD_INVALID, { params: { reason }, cause })
}

/** Rejects pasted text that is over 2,000,000 characters or blank, whichever way it will be read. */
export function assertUsableClipboardText(text: string): void {
  if (text.length > SNIPPET_LIMITS.maxPayloadChars) throw invalid('too large')
  if (text.trim() === '') throw invalid('empty')
}

/** Reads the bookmarklet's clipboard text, at most 2,000,000 characters: { blocks, pageText }, or the older bare array of block strings. */
export function parseClipboardPayload(text: string): ClipboardPayload {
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
