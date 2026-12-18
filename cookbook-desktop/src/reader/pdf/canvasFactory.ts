import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas'
import type { Canvas, SKRSContext2D } from '@napi-rs/canvas'

interface CanvasAndContext {
  canvas: Canvas | null
  context: SKRSContext2D | null
}

/** The canvases pdf.js draws into, backed by @napi-rs/canvas; pdf.js would pick a DOM factory in a utility process. */
export class NapiCanvasFactory {
  create(width: number, height: number): { canvas: Canvas; context: SKRSContext2D } {
    const canvas = createCanvas(width, height)
    return { canvas, context: canvas.getContext('2d') }
  }

  reset(target: CanvasAndContext, width: number, height: number): void {
    if (target.canvas === null) return
    target.canvas.width = width
    target.canvas.height = height
  }

  destroy(target: CanvasAndContext): void {
    if (target.canvas !== null) {
      target.canvas.width = 0
      target.canvas.height = 0
    }
    target.canvas = null
    target.context = null
  }

  getNoAlphaContext(canvas: Canvas): SKRSContext2D {
    return canvas.getContext('2d', { alpha: false })
  }
}

/** pdf.js draws with these browser classes; outside a browser they must exist as globals before the first render. */
export function installCanvasGlobals(): void {
  const present: Record<string, unknown> = globalThis
  const missing = Object.entries({ Path2D, DOMMatrix, ImageData }).filter(([name]) => present[name] === undefined)
  Object.assign(globalThis, Object.fromEntries(missing))
}
