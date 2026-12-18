import { describe, expect, it } from 'vitest'
import { pageOfLines } from '../../testSupport/pdfSupport'
import type { PdfPage } from './pdfPage'
import { isScanCandidate } from './scanPage'

function pageWith(readableChars: number, imageCoverage: number): PdfPage {
  return { ...pageOfLines(readableChars === 0 ? [] : ['a'.repeat(readableChars)]), imageCoverage }
}

describe('isScanCandidate', () => {
  it.each([
    [0, 0, true],
    [19, 0, true],
    [20, 0, false],
    [19, 1, true],
  ])('a page with %s readable characters and %s image coverage is a candidate: %s', (chars, coverage, expected) => {
    expect(isScanCandidate(pageWith(chars, coverage))).toBe(expected)
  })

  it.each([
    [0.49, 61, false],
    [0.5, 61, true],
    [0.5, 99, true],
    [0.5, 100, false],
    [1, 100, false],
    [1, 150, false],
    [0.9, 61, true],
  ])('with image coverage %s and %s readable characters the page is a candidate: %s', (coverage, chars, expected) => {
    expect(isScanCandidate(pageWith(chars, coverage))).toBe(expected)
  })

  it('counts readable characters, not whitespace', () => {
    const page = { ...pageOfLines([`${'a'.repeat(30)}${' '.repeat(200)}`]), imageCoverage: 0 }
    expect(isScanCandidate(page)).toBe(false)
    expect(isScanCandidate({ ...page, imageCoverage: 0.9 })).toBe(true)
  })
})
