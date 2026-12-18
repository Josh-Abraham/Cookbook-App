import { loadImage } from '@napi-rs/canvas'
import type { Canvas } from '@napi-rs/canvas'
import { scaledForRecognition } from './ocr/canvasPrep'
import { renderPdfPage } from './pdf/renderPdfPage'
import type { PreparedImageReply, PreparedPdfPageReply } from './readerProtocol'

function errorNameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'NonError'
}

async function pngOf(canvas: Canvas): Promise<Uint8Array> {
  return new Uint8Array(await canvas.encode('png'))
}

/** The canvas recognition starts from for this image, as PNG bytes. Never throws. */
export async function prepareImage(bytes: Uint8Array): Promise<PreparedImageReply> {
  let canvas: Canvas
  try {
    canvas = scaledForRecognition(await loadImage(bytes))
  } catch (error: unknown) {
    return { ok: false, failure: 'undecodable', errorName: errorNameOf(error) }
  }
  try {
    return { ok: true, bytes: await pngOf(canvas) }
  } catch (error: unknown) {
    return { ok: false, failure: 'unexpected', errorName: errorNameOf(error) }
  }
}

/** The canvas recognition starts from for this PDF page, as PNG bytes. Never throws. */
export async function preparePdfPage(bytes: Uint8Array, pageNumber: number): Promise<PreparedPdfPageReply> {
  const render = await renderPdfPage(bytes, pageNumber)
  if (!render.ok) return render
  try {
    return { ok: true, bytes: await pngOf(render.canvas) }
  } catch (error: unknown) {
    return { ok: false, failure: 'unexpected', errorName: errorNameOf(error) }
  }
}
