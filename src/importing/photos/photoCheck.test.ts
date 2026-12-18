import { describe, expect, it } from 'vitest'
import { AppError } from '../../errors/appError'
import { bmpHeaderBytes, heicBytes, jpegHeaderBytes, pngHeaderBytes, readImageFixture, webpHeaderBytes } from '../../testSupport/imageSupport'
import { assertImportablePhoto } from './photoCheck'

function failureOf(bytes: Uint8Array): AppError {
  try {
    assertImportablePhoto(bytes)
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected a failure')
}

const FIFTY_MEGAPIXELS = 50_000_000

describe('assertImportablePhoto size limit, decided from the header alone', () => {
  it('accepts exactly 50 megapixels in every format', () => {
    expect(() => assertImportablePhoto(pngHeaderBytes(10_000, 5_000))).not.toThrow()
    expect(() => assertImportablePhoto(pngHeaderBytes(FIFTY_MEGAPIXELS, 1))).not.toThrow()
    expect(() => assertImportablePhoto(jpegHeaderBytes(10_000, 5_000))).not.toThrow()
    expect(() => assertImportablePhoto(webpHeaderBytes('extended', 10_000, 5_000))).not.toThrow()
    expect(() => assertImportablePhoto(bmpHeaderBytes(10_000, 5_000))).not.toThrow()
  })

  it.each([
    ['PNG', pngHeaderBytes(FIFTY_MEGAPIXELS + 1, 1)],
    ['PNG by height', pngHeaderBytes(1, FIFTY_MEGAPIXELS + 1)],
    ['PNG at 10001 x 5000', pngHeaderBytes(10_001, 5_000)],
    ['JPEG at 10001 x 5000', jpegHeaderBytes(10_001, 5_000)],
    ['WebP at 10001 x 5000', webpHeaderBytes('extended', 10_001, 5_000)],
    ['BMP at 10001 x 5000', bmpHeaderBytes(10_001, 5_000)],
    ['top-down BMP at 10001 x 5000', bmpHeaderBytes(10_001, -5_000)],
    ['PNG far past any decoder limit', pngHeaderBytes(4_000_000_000, 4_000_000_000)],
  ])('rejects one pixel over in a %s with the megapixel reason, with no pixel data present', (_name, bytes) => {
    const error = failureOf(bytes)
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('more than 50 megapixels')
  })
})

describe('assertImportablePhoto reasons', () => {
  it.each(['heic', 'heix', 'mif1', 'msf1'])('says to save an iPhone photo as JPEG for brand %s', (brand) => {
    const error = failureOf(heicBytes(brand))
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('it is an iPhone HEIC photo; save it as JPEG and try again')
  })

  it('says it is not a photo for a TIFF', () => {
    expect(failureOf(Uint8Array.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0])).message).toContain('it is not a photo Cookbook can read')
  })

  it('says it is not a photo when the header cannot be read', () => {
    const error = failureOf(pngHeaderBytes(10, 10).subarray(0, 12))
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('it is not a photo Cookbook can read')
  })

  it('says it is not a photo for empty bytes', () => {
    expect(failureOf(new Uint8Array(0)).message).toContain('it is not a photo Cookbook can read')
  })

  it('accepts the real photo fixtures', () => {
    for (const name of ['clean.png', 'exif-rotated.jpg', 'photo-like.jpg', 'sideways.png', 'tiny.png', 'blank.png']) {
      expect(() => assertImportablePhoto(readImageFixture(name))).not.toThrow()
    }
  })
})
