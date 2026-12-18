import { describe, expect, it } from 'vitest'
import { isScanCandidate } from '../../importing/pdf/scanPage'
import { pagesToText } from '../../importing/pdf/readingOrder'
import { readableCharacterCount } from '../../importing/text/outcomeFromReadText'
import { readPdfFixture } from '../../testSupport/pdfSupport'
import { extractPdfText } from './extractPdfText'

async function onlyPage(name: string) {
  const result = await extractPdfText(readPdfFixture(name))
  if (!result.ok) throw new Error(`extraction failed: ${result.failure}`)
  expect(result.pages).toHaveLength(1)
  const [page] = result.pages
  if (page === undefined) throw new Error('no page')
  return page
}

describe('scan detection on real extracted PDFs', () => {
  it('keeps a text recipe with a hero photo over half the page on the text path', async () => {
    const page = await onlyPage('hero-photo-text.pdf')
    expect(page.imageCoverage).toBeGreaterThan(0.5)
    expect(readableCharacterCount(pagesToText([page]))).toBeGreaterThanOrEqual(150)
    expect(isScanCandidate(page)).toBe(false)
  })

  it('keeps a text recipe over a full-page background texture on the text path', async () => {
    const page = await onlyPage('background-texture-text.pdf')
    expect(page.imageCoverage).toBeGreaterThan(0.5)
    expect(readableCharacterCount(pagesToText([page]))).toBeGreaterThanOrEqual(100)
    expect(isScanCandidate(page)).toBe(false)
  })

  it('treats a scan carrying a 61-character stamp layer as an OCR candidate', async () => {
    const page = await onlyPage('stamped-scan.pdf')
    expect(page.imageCoverage).toBeGreaterThan(0.5)
    const readable = readableCharacterCount(pagesToText([page]))
    expect(readable).toBeGreaterThanOrEqual(20)
    expect(readable).toBeLessThan(100)
    expect(isScanCandidate(page)).toBe(true)
  })

  it('still treats an image-only scan as a candidate with no text layer', async () => {
    const page = await onlyPage('image-only.pdf')
    expect(readableCharacterCount(pagesToText([page]))).toBe(0)
    expect(isScanCandidate(page)).toBe(true)
  })

  it('does not call an ordinary text PDF a candidate and measures no image coverage on it', async () => {
    const page = (await extractPdfText(readPdfFixture('single-column.pdf')))
    if (!page.ok) throw new Error('extraction failed')
    for (const each of page.pages) {
      expect(each.imageCoverage).toBe(0)
      expect(isScanCandidate(each)).toBe(false)
    }
  })

  it('reads the real chocolate chip PDF as a short text layer on a mostly-image page, which is a candidate', async () => {
    const result = await extractPdfText(readPdfFixture('handwritten/chocolate-chip-cookies.pdf'))
    if (!result.ok) throw new Error(`extraction failed: ${result.failure}`)
    expect(result.pages.length).toBeGreaterThanOrEqual(1)
    for (const page of result.pages) expect(isScanCandidate(page)).toBe(true)
  })

  it('reads the real handwritten PDF as scan pages', async () => {
    const result = await extractPdfText(readPdfFixture('handwritten/cheese-samosa-and-kaka.pdf'))
    if (!result.ok) throw new Error(`extraction failed: ${result.failure}`)
    expect(result.pages.length).toBeGreaterThanOrEqual(1)
    for (const page of result.pages) expect(isScanCandidate(page)).toBe(true)
  })
})
