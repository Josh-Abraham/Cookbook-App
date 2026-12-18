import { loadImage } from '@napi-rs/canvas'
import type { Canvas } from '@napi-rs/canvas'
import type { RecognizedItem } from '../import/ocr/ocrPort'
import { scaledForRecognition } from './ocr/canvasPrep'
import { renderPdfPage } from './pdf/renderPdfPage'
import { recognizeCanvas } from './ocr/recognizeCanvas'
import type { ImageReply, PdfPageReply } from './readerProtocol'
import { withRecognizer } from './ocr/tesseractRecognizer'

function errorNameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'NonError'
}

async function recognized(canvas: Canvas, prepareMs: number): Promise<RecognizedItem> {
  const startedAt = performance.now()
  const result = await withRecognizer((recognizer) => recognizeCanvas(canvas, recognizer))
  return { ...result, prepareMs, ocrMs: performance.now() - startedAt }
}

/** Decodes an image (EXIF orientation applied by the decoder), scales it for recognition and reads its text. Never throws. */
export async function recognizeImage(bytes: Uint8Array): Promise<ImageReply> {
  const startedAt = performance.now()
  let canvas: Canvas
  try {
    canvas = scaledForRecognition(await loadImage(bytes))
  } catch (error: unknown) {
    return { ok: false, failure: 'undecodable', errorName: errorNameOf(error) }
  }
  const decodeMs = performance.now() - startedAt
  try {
    return { ok: true, item: await recognized(canvas, decodeMs) }
  } catch (error: unknown) {
    return { ok: false, failure: 'unexpected', errorName: errorNameOf(error) }
  }
}

/** Renders one PDF page and reads its text. Never throws. */
export async function recognizePdfPage(bytes: Uint8Array, pageNumber: number): Promise<PdfPageReply> {
  const render = await renderPdfPage(bytes, pageNumber)
  if (!render.ok) return render
  try {
    return { ok: true, item: await recognized(render.canvas, render.renderMs) }
  } catch (error: unknown) {
    return { ok: false, failure: 'unexpected', errorName: errorNameOf(error) }
  }
}
