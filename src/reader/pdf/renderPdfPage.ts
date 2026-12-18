import { createCanvas } from '@napi-rs/canvas'
import type { Canvas } from '@napi-rs/canvas'
import type { RenderParameters } from 'pdfjs-dist/types/src/display/api'
import type { PageViewport } from 'pdfjs-dist/types/src/display/page_viewport'
import { OCR_LIMITS } from '../../import/ocr/ocrLimits'
import { installCanvasGlobals, NapiCanvasFactory } from './canvasFactory'
import { pdfFailureOf, withPdfDocument } from './pdfDocument'
import type { PdfFailure } from './pdfDocument'

const POINTS_PER_INCH = 72
const RENDER_DPI = 300
const BYTES_PER_PIXEL = 4

// pdf.js types its render target as a DOM canvas but only calls the 2D drawing API, which @napi-rs/canvas implements.
function domTyped(canvas: Canvas, viewport: PageViewport): RenderParameters {
  return { canvas: canvas as unknown as HTMLCanvasElement, canvasContext: canvas.getContext('2d') as unknown as CanvasRenderingContext2D, viewport }
}

export type PageRender =
  | { readonly ok: true; readonly canvas: Canvas; readonly renderMs: number }
  | ({ readonly ok: false } & PdfFailure)

/** Renders one page at 300 DPI, its long edge capped, into a canvas. Never throws; failures come back as data. */
export async function renderPdfPage(bytes: Uint8Array, pageNumber: number): Promise<PageRender> {
  installCanvasGlobals()
  const startedAt = performance.now()
  try {
    const canvas = await withPdfDocument(
      bytes,
      {
        CanvasFactory: NapiCanvasFactory,
        maxImageSize: OCR_LIMITS.maxMegapixels * 1_000_000,
        canvasMaxAreaInBytes: OCR_LIMITS.maxLongEdgePixels ** 2 * BYTES_PER_PIXEL,
      },
      async (document) => {
        const page = await document.getPage(pageNumber)
        const unscaled = page.getViewport({ scale: 1 })
        const scale = Math.min(RENDER_DPI / POINTS_PER_INCH, OCR_LIMITS.maxLongEdgePixels / Math.max(unscaled.width, unscaled.height))
        const viewport = page.getViewport({ scale })
        const target = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
        await page.render(domTyped(target, viewport)).promise
        return target
      },
    )
    return { ok: true, canvas, renderMs: performance.now() - startedAt }
  } catch (error: unknown) {
    return { ok: false, ...pdfFailureOf(error) }
  }
}
