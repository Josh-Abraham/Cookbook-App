import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { PDF_LIMITS } from '../../import/pdf/pdfLimits'
import type { PdfExtractionResult, PdfPage, PdfTextItem } from '../../import/pdf/pdfPage'
import { imageCoverage } from './imageCoverage'
import { pdfFailureOf, withPdfDocument } from './pdfDocument'

function failureOf(error: unknown): PdfExtractionResult {
  return { ok: false, ...pdfFailureOf(error) }
}

function toTextItem(item: unknown, pageHeight: number): PdfTextItem | null {
  if (typeof item !== 'object' || item === null || !('str' in item) || !('transform' in item)) return null
  const { str, transform } = item
  if (typeof str !== 'string' || !Array.isArray(transform)) return null
  const [a, b, , , x, baseline] = transform
  if (![a, b, x, baseline].every((value) => typeof value === 'number')) return null
  const width = 'width' in item && typeof item.width === 'number' ? item.width : 0
  const height = 'height' in item && typeof item.height === 'number' && item.height > 0 ? item.height : Math.hypot(a, b)
  return { text: str, x, y: pageHeight - baseline, width, fontSize: height }
}

// A page whose images cannot be measured is treated as having none, which is how slice 4 read every page.
async function imageCoverageOf(page: PDFPageProxy, pageArea: number): Promise<number> {
  try {
    return imageCoverage(await page.getOperatorList(), pageArea)
  } catch {
    return 0
  }
}

async function readPages(document: PDFDocumentProxy): Promise<PdfExtractionResult> {
  if (document.numPages > PDF_LIMITS.maxPages) return { ok: false, failure: 'too_many_pages' }
  const pages: PdfPage[] = []
  let charsLeft: number = PDF_LIMITS.maxChars
  for (let pageNumber = 1; pageNumber <= document.numPages && charsLeft > 0; pageNumber += 1) {
    const page = await document.getPage(pageNumber)
    const [left = 0, bottom = 0, right = 0, top = 0] = page.view
    const content = await page.getTextContent()
    const items: PdfTextItem[] = []
    for (const raw of content.items) {
      if (items.length >= PDF_LIMITS.maxItemsPerPage || charsLeft <= 0) break
      const item = toTextItem(raw, top)
      if (item === null || item.text === '') continue
      const text = item.text.slice(0, charsLeft)
      charsLeft -= text.length
      items.push({ ...item, text })
    }
    const width = right - left
    const height = top - bottom
    pages.push({ pageNumber, width, height, imageCoverage: await imageCoverageOf(page, width * height), items })
  }
  return { ok: true, pages }
}

/** Reads every page's positioned text with pdf.js' legacy build. Never throws; failures come back as data. */
export async function extractPdfText(bytes: Uint8Array): Promise<PdfExtractionResult> {
  try {
    return await withPdfDocument(bytes, {}, readPages)
  } catch (error: unknown) {
    return failureOf(error)
  }
}
