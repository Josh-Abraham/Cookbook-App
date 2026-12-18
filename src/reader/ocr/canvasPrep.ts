import { createCanvas } from '@napi-rs/canvas'
import type { Canvas, Image } from '@napi-rs/canvas'
import { OCR_LIMITS } from '../../import/ocr/ocrLimits'

const UPSCALE_FACTOR = 2

function resized(source: Canvas | Image, factor: number, background?: string): Canvas {
  const canvas = createCanvas(Math.max(1, Math.round(source.width * factor)), Math.max(1, Math.round(source.height * factor)))
  const context = canvas.getContext('2d')
  if (background !== undefined) {
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Long edges over 4000 px are scaled down to 4000, under 1500 px scaled up 2x, so recognition always sees text at a readable size. */
export function scaledForRecognition(source: Canvas | Image): Canvas {
  const longEdge = Math.max(source.width, source.height)
  if (longEdge > OCR_LIMITS.maxLongEdgePixels) return resized(source, OCR_LIMITS.maxLongEdgePixels / longEdge)
  if (longEdge < OCR_LIMITS.upscaleBelowPixels) return resized(source, UPSCALE_FACTOR)
  return resized(source, 1)
}

/** A copy on a white background, scaled down (never up) so its long edge is at most maxLongEdge; transparency becomes white. */
export function fittedOnWhite(source: Canvas | Image, maxLongEdge: number): Canvas {
  return resized(source, Math.min(1, maxLongEdge / Math.max(source.width, source.height)), 'white')
}

/** A copy whose long edge is about 1000 px, cheap enough to try several rotations on. */
export function downscaledForProbe(source: Canvas): Canvas {
  const longEdge = Math.max(source.width, source.height)
  return resized(source, Math.min(1, OCR_LIMITS.probeLongEdgePixels / longEdge))
}

export function rotatedBy(source: Canvas, degrees: 90 | 270): Canvas {
  const canvas = createCanvas(source.height, source.width)
  const context = canvas.getContext('2d')
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate((degrees * Math.PI) / 180)
  context.drawImage(source, -source.width / 2, -source.height / 2)
  return canvas
}
