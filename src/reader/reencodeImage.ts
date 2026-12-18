import { loadImage } from '@napi-rs/canvas'
import { IMAGE_LIMITS } from '../images/imageLimits'
import { fittedOnWhite } from './ocr/canvasPrep'
import type { ReencodeReply } from './readerProtocol'

function errorNameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'NonError'
}

/** Decodes an image (EXIF orientation applied by the decoder), fits it within the stored size on white and encodes a fresh JPEG, which carries no metadata. Never throws. */
export async function reencodeImage(bytes: Uint8Array): Promise<ReencodeReply> {
  try {
    const canvas = fittedOnWhite(await loadImage(bytes), IMAGE_LIMITS.maxLongEdgePixels)
    return { ok: true, bytes: new Uint8Array(await canvas.encode('jpeg', IMAGE_LIMITS.jpegQuality)) }
  } catch (error: unknown) {
    return { ok: false, failure: 'undecodable', errorName: errorNameOf(error) }
  }
}
