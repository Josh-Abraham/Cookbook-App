import { describe, expect, it } from 'vitest'
import { AppError } from './appError'
import { ERRORS } from './catalogue'

describe('photo and OCR catalogue entries', () => {
  it.each([
    ['IMPORT_IMAGE_UNREADABLE', 422],
    ['IMPORT_OCR_NO_TEXT', 422],
  ] as const)('%s has status %i, a matching code and a user message', (name, status) => {
    expect(ERRORS[name].status).toBe(status)
    expect(ERRORS[name].code).toBe(name)
    expect(ERRORS[name].userMessage).toBeTruthy()
  })

  it('no longer has IMPORT_PDF_SCANNED', () => {
    expect(Object.keys(ERRORS)).not.toContain('IMPORT_PDF_SCANNED')
    expect(Object.values(ERRORS).map((definition) => definition.code)).not.toContain('IMPORT_PDF_SCANNED')
  })

  it.each(['that photo', 'those photos', 'that PDF'])('words the no-text message for %s', (thing) => {
    const error = new AppError(ERRORS.IMPORT_OCR_NO_TEXT, { params: { thing } })
    expect(error.userMessage).toBe(`Cookbook couldn't read any text in ${thing}. Try a sharper, well-lit photo taken straight on.`)
    expect(error.message).toContain(thing)
    expect(error.message).not.toContain('{')
  })

  it('puts the reason in the image-unreadable messages', () => {
    const error = new AppError(ERRORS.IMPORT_IMAGE_UNREADABLE, { params: { reason: 'it is larger than 25 MB' } })
    expect(error.message).toContain('it is larger than 25 MB')
    expect(error.userMessage).toContain('it is larger than 25 MB')
  })
})
