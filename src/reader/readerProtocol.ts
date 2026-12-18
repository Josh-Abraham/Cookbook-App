import { z } from 'zod'
import type { RecognizedItem } from '../import/ocr/ocrPort'
import type { PdfFailureKind } from '../import/pdf/pdfPage'
import type { ImageFailureKind } from '../import/ocr/imageUnreadable'

/** Everything the main process can ask the reader process to do. */
export type ReaderRequest =
  | { readonly kind: 'extractPdfText'; readonly bytes: Uint8Array }
  | { readonly kind: 'recognizeImage'; readonly bytes: Uint8Array }
  | { readonly kind: 'recognizePdfPage'; readonly bytes: Uint8Array; readonly pageNumber: number }
  | { readonly kind: 'reencodeImage'; readonly bytes: Uint8Array }
  | { readonly kind: 'prepareImage'; readonly bytes: Uint8Array }
  | { readonly kind: 'preparePdfPage'; readonly bytes: Uint8Array; readonly pageNumber: number }

export const replyEnvelopeSchema = z.object({ id: z.number(), reply: z.unknown() })

const bytesSchema = z.instanceof(Uint8Array)

export const envelopeSchema = z.object({
  id: z.number(),
  request: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('extractPdfText'), bytes: bytesSchema }),
    z.object({ kind: z.literal('recognizeImage'), bytes: bytesSchema }),
    z.object({ kind: z.literal('recognizePdfPage'), bytes: bytesSchema, pageNumber: z.number().int().positive() }),
    z.object({ kind: z.literal('reencodeImage'), bytes: bytesSchema }),
    z.object({ kind: z.literal('prepareImage'), bytes: bytesSchema }),
    z.object({ kind: z.literal('preparePdfPage'), bytes: bytesSchema, pageNumber: z.number().int().positive() }),
  ]),
})

const itemSchema = z.object({
  text: z.string(),
  confidence: z.number(),
  passes: z.number(),
  prepareMs: z.number(),
  ocrMs: z.number(),
})

const pdfFailures = ['password', 'damaged', 'too_many_pages', 'unexpected'] as const satisfies ReadonlyArray<PdfFailureKind>
const imageFailures = ['undecodable', 'unexpected'] as const satisfies ReadonlyArray<ImageFailureKind>

const textItemSchema = z.object({ text: z.string(), x: z.number(), y: z.number(), width: z.number(), fontSize: z.number() })
const pageSchema = z.object({ pageNumber: z.number(), width: z.number(), height: z.number(), imageCoverage: z.number(), items: z.array(textItemSchema) })

export const extractReplySchema = z.union([
  z.object({ ok: z.literal(true), pages: z.array(pageSchema) }),
  z.object({ ok: z.literal(false), failure: z.enum(pdfFailures), errorName: z.string().optional() }),
])

export const imageReplySchema = z.union([
  z.object({ ok: z.literal(true), item: itemSchema }),
  z.object({ ok: z.literal(false), failure: z.enum(imageFailures), errorName: z.string().optional() }),
])

export const reencodeReplySchema = z.union([
  z.object({ ok: z.literal(true), bytes: bytesSchema }),
  z.object({ ok: z.literal(false), failure: z.enum(imageFailures), errorName: z.string().optional() }),
])

export const preparedImageReplySchema = reencodeReplySchema

export const preparedPdfPageReplySchema = z.union([
  z.object({ ok: z.literal(true), bytes: bytesSchema }),
  z.object({ ok: z.literal(false), failure: z.enum(pdfFailures), errorName: z.string().optional() }),
])

export const pdfPageReplySchema = z.union([
  z.object({ ok: z.literal(true), item: itemSchema }),
  z.object({ ok: z.literal(false), failure: z.enum(pdfFailures), errorName: z.string().optional() }),
])

export type ImageReply =
  | { readonly ok: true; readonly item: RecognizedItem }
  | { readonly ok: false; readonly failure: ImageFailureKind; readonly errorName: string }

export type ReencodeReply =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly failure: ImageFailureKind; readonly errorName: string }

export type PdfPageReply =
  | { readonly ok: true; readonly item: RecognizedItem }
  | { readonly ok: false; readonly failure: PdfFailureKind; readonly errorName: string }


export type PreparedImageReply = ReencodeReply

export type PreparedPdfPageReply =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly failure: PdfFailureKind; readonly errorName: string }
