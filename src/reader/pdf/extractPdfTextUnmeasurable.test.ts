import { describe, expect, it, vi } from 'vitest'
import { extractPdfText } from './extractPdfText'

const unmeasurablePage = {
  view: [0, 0, 612, 792],
  getTextContent: () => Promise.resolve({ items: [] }),
  getOperatorList: () => Promise.reject(new Error('operator list unavailable')),
}

vi.mock('./pdfDocument', () => ({
  pdfFailureOf: () => ({ failure: 'unexpected', errorName: 'Error' }),
  withPdfDocument: (_bytes: Uint8Array, _options: object, work: (document: unknown) => Promise<unknown>) =>
    work({ numPages: 1, getPage: () => Promise.resolve(unmeasurablePage) }),
}))

describe('extractPdfText when a page operator list cannot be read', () => {
  it('counts the page as image coverage 0 and still returns it', async () => {
    expect(await extractPdfText(new Uint8Array([1]))).toMatchObject({ ok: true, pages: [{ pageNumber: 1, width: 612, height: 792, imageCoverage: 0 }] })
  })
})
