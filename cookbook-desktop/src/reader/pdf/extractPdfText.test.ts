import { describe, expect, it } from 'vitest'
import { PDF_LIMITS } from '../../importing/pdf/pdfLimits'
import { pagesToText } from '../../importing/pdf/readingOrder'
import { encryptedPdfBytes, pdfHeaderBytes, pdfWithPageContents, readPdfFixture, textShowOperators } from '../../testSupport/pdfSupport'
import { extractPdfText } from './extractPdfText'
import type { PdfExtractionResult, PdfPage } from '../../importing/pdf/pdfPage'

function pagesOf(result: PdfExtractionResult): ReadonlyArray<PdfPage> {
  if (!result.ok) throw new Error(`expected pages, got ${result.failure} (${result.errorName ?? ''})`)
  return result.pages
}

describe('extractPdfText with real pdf.js (A8, A10, A11)', () => {
  it('reads the text of a single-column PDF with top-left based coordinates in reading order', async () => {
    const pages = pagesOf(await extractPdfText(readPdfFixture('single-column.pdf')))
    expect(pages.length).toBeGreaterThanOrEqual(1)
    const text = pagesToText(pages)
    expect(text).toMatch(/ingredients/i)
    const firstItem = pages[0]?.items[0]
    expect(firstItem?.y).toBeGreaterThan(0)
    expect(firstItem?.y).toBeLessThan(pages[0]?.height ?? 0)
  })

  it('reads two columns left before right', async () => {
    const text = pagesToText(pagesOf(await extractPdfText(readPdfFixture('two-column.pdf'))))
    const ingredients = text.search(/ingredients/i)
    const method = text.search(/method|instructions|directions/i)
    expect(ingredients).toBeGreaterThanOrEqual(0)
    expect(method).toBeGreaterThan(ingredients)
  })

  it('reads an image-only PDF as pages with no readable text', async () => {
    const pages = pagesOf(await extractPdfText(readPdfFixture('image-only.pdf')))
    expect(pages.length).toBeGreaterThanOrEqual(1)
    expect(pagesToText(pages).replace(/\s/g, '')).toHaveLength(0)
  })

  it('refuses 31 pages before reading any text', async () => {
    expect(await extractPdfText(readPdfFixture('thirty-one-pages.pdf'))).toMatchObject({ ok: false, failure: 'too_many_pages' })
  })

  it('accepts exactly 30 pages and refuses 31 built the same way', async () => {
    const page = textShowOperators(['hello'])
    expect(pagesOf(await extractPdfText(pdfWithPageContents(Array.from({ length: 30 }, () => page))))).toHaveLength(30)
    expect(await extractPdfText(pdfWithPageContents(Array.from({ length: 31 }, () => page)))).toMatchObject({ ok: false, failure: 'too_many_pages' })
  })

  it('stops at 20,000 text items on a page and keeps what it read', async () => {
    const texts = Array.from({ length: PDF_LIMITS.maxItemsPerPage + 500 }, (_, index) => `w${index}`)
    const pages = pagesOf(await extractPdfText(pdfWithPageContents([textShowOperators(texts)])))
    expect(pages[0]?.items.length).toBe(PDF_LIMITS.maxItemsPerPage)
  })

  it('stops after 2,000,000 characters in total and keeps what it read', async () => {
    const chunk = 'a'.repeat(100)
    const page = textShowOperators(Array.from({ length: 15_000 }, () => chunk))
    const pages = pagesOf(await extractPdfText(pdfWithPageContents([page, page])))
    const characters = pages.reduce((sum, current) => sum + current.items.reduce((inner, item) => inner + item.text.length, 0), 0)
    expect(characters).toBeLessThanOrEqual(PDF_LIMITS.maxChars)
    expect(characters).toBeGreaterThan(0)
  })

  it('reports a truncated PDF as damaged', async () => {
    const result = await extractPdfText(readPdfFixture('corrupt.pdf'))
    expect(result).toMatchObject({ ok: false, failure: 'damaged' })
  })

  it.each([
    ['garbage with a header', pdfHeaderBytes('this is not a pdf body')],
    ['an empty file', new Uint8Array(0)],
    ['plain text', new TextEncoder().encode('just some words')],
  ])('reports %s as damaged', async (_name, bytes) => {
    expect(await extractPdfText(bytes)).toMatchObject({ ok: false, failure: 'damaged' })
  })

  it('reports a password-protected PDF as a password failure', async () => {
    expect(await extractPdfText(encryptedPdfBytes('open-sesame'))).toMatchObject({ ok: false, failure: 'password', errorName: 'PasswordException' })
  })

  it('opens a PDF with owner-only restrictions and no user password', async () => {
    const pages = pagesOf(await extractPdfText(encryptedPdfBytes('')))
    expect(pages).toHaveLength(1)
  })

  it('never throws, whatever the bytes', async () => {
    await expect(extractPdfText(Uint8Array.from([0, 1, 2, 3, 255]))).resolves.toMatchObject({ ok: false })
  })

  it('keeps the caps in the limits it enforces', () => {
    expect(PDF_LIMITS).toMatchObject({ maxBytes: 20 * 1024 * 1024, maxPages: 30, maxChars: 2_000_000, maxItemsPerPage: 20_000, deadlineMs: 20_000 })
  })
})
