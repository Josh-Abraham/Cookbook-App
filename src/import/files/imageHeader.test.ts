import { describe, expect, it } from 'vitest'
import { bmpHeaderBytes, heicBytes, jpegHeaderBytes, pngHeaderBytes, readImageFixture, tinyBmpBytes, webpHeaderBytes } from '../../testSupport/imageSupport'
import type { WebpKind } from '../../testSupport/imageSupport'
import { readImageHeader } from './imageHeader'

const textBytes = (text: string): number[] => [...text].map((character) => character.charCodeAt(0))

describe('readImageHeader dimensions from the header alone', () => {
  it('reads a PNG', () => {
    expect(readImageHeader(pngHeaderBytes(1234, 567))).toEqual({ kind: 'image', format: 'png', width: 1234, height: 567 })
  })

  it.each([0xc0, 0xc1, 0xc2])('reads a JPEG whose frame marker is %i', (marker) => {
    expect(readImageHeader(jpegHeaderBytes(1234, 567, marker))).toEqual({ kind: 'image', format: 'jpeg', width: 1234, height: 567 })
  })

  it.each<WebpKind>(['lossy', 'lossless', 'extended'])('reads a %s WebP', (kind) => {
    expect(readImageHeader(webpHeaderBytes(kind, 1234, 567))).toEqual({ kind: 'image', format: 'webp', width: 1234, height: 567 })
  })

  it('reads an extended WebP wider than 16 bits', () => {
    expect(readImageHeader(webpHeaderBytes('extended', 70_000, 3))).toMatchObject({ width: 70_000, height: 3 })
  })

  it('reads a BMP', () => {
    expect(readImageHeader(bmpHeaderBytes(1234, 567))).toEqual({ kind: 'image', format: 'bmp', width: 1234, height: 567 })
  })

  it('reads a top-down BMP, whose height is stored negative, as a positive height', () => {
    expect(readImageHeader(bmpHeaderBytes(1234, -567))).toMatchObject({ kind: 'image', format: 'bmp', width: 1234, height: 567 })
  })

  it('reads the real fixtures', () => {
    expect(readImageHeader(readImageFixture('clean.png'))).toMatchObject({ kind: 'image', format: 'png', width: 1200 })
    expect(readImageHeader(readImageFixture('exif-rotated.jpg'))).toMatchObject({ kind: 'image', format: 'jpeg' })
    expect(readImageHeader(readImageFixture('photo-like.jpg'))).toMatchObject({ kind: 'image', format: 'jpeg' })
    expect(readImageHeader(tinyBmpBytes())).toEqual({ kind: 'image', format: 'bmp', width: 2, height: 2 })
  })

  it('finds the frame of a JPEG after an APP segment and fill bytes', () => {
    const filled = Uint8Array.from([0xff, 0xd8, 0xff, 0xff, 0xff, 0xe1, 0x00, 0x04, 0, 0, ...jpegHeaderBytes(321, 123).subarray(2)])
    expect(readImageHeader(filled)).toMatchObject({ kind: 'image', width: 321, height: 123 })
  })
})

describe('readImageHeader decides the format by magic bytes', () => {
  it.each(['heic', 'heix', 'mif1', 'msf1'])('reports the %s brand as HEIC', (brand) => {
    expect(readImageHeader(heicBytes(brand))).toEqual({ kind: 'heic' })
  })

  it('reports the committed HEIC stub as HEIC', () => {
    expect(readImageHeader(readImageFixture('iphone.heic'))).toEqual({ kind: 'heic' })
  })

  it('does not call an AVIF or MP4 container HEIC', () => {
    expect(readImageHeader(heicBytes('avif'))).toEqual({ kind: 'unsupported' })
    expect(readImageHeader(heicBytes('isom'))).toEqual({ kind: 'unsupported' })
  })

  it.each([
    ['TIFF little-endian', [0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]],
    ['TIFF big-endian', [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8]],
    ['GIF', textBytes('GIF89a')],
    ['a PDF', textBytes('%PDF-1.7\n')],
    ['plain text', textBytes('Butter chicken: 1 cup yoghurt')],
    ['nothing at all', []],
    ['a single byte', [0x42]],
  ])('reports %s as unsupported', (_name, bytes) => {
    expect(readImageHeader(Uint8Array.from(bytes))).toEqual({ kind: 'unsupported' })
  })
})

describe('readImageHeader unreadable headers', () => {
  it.each([
    ['a PNG cut inside IHDR', pngHeaderBytes(10, 10).subarray(0, 20)],
    ['a PNG signature with no IHDR', pngHeaderBytes(10, 10).subarray(0, 8)],
    ['a PNG with a zero width', pngHeaderBytes(0, 10)],
    ['a PNG with a zero height', pngHeaderBytes(10, 0)],
    ['a JPEG that is only its first marker', Uint8Array.from([0xff, 0xd8, 0xff])],
    ['a JPEG that reaches start-of-scan before any frame', Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0, 0])],
    ['a JPEG whose frame is cut short', jpegHeaderBytes(10, 10).subarray(0, 28)],
    ['a JPEG with a zero width', jpegHeaderBytes(0, 10)],
    ['a JPEG with a non-marker byte where a marker should start', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0x12, 0x34, 0x56, 0x78])],
    ['a WebP shorter than its header', webpHeaderBytes('lossy', 10, 10).subarray(0, 25)],
    ['a lossless WebP without its signature byte', Uint8Array.from(webpHeaderBytes('lossless', 10, 10).map((byte, index) => (index === 20 ? 0 : byte)))],
    ['a lossy WebP without its start code', Uint8Array.from(webpHeaderBytes('lossy', 10, 10).map((byte, index) => (index === 23 ? 0 : byte)))],
    ['a WebP with an unknown first chunk', Uint8Array.from(webpHeaderBytes('lossy', 10, 10).map((byte, index) => (index === 12 ? 0x5a : byte)))],
    ['a BMP shorter than its info header', bmpHeaderBytes(10, 10).subarray(0, 20)],
    ['a BMP with a zero width', bmpHeaderBytes(0, 10)],
    ['a BMP with a zero height', bmpHeaderBytes(10, 0)],
  ])('reports %s as unreadable, not as an image of some guessed size', (_name, bytes) => {
    expect(readImageHeader(bytes)).toEqual({ kind: 'unreadable' })
  })

  it('does not throw on a real file cut at every length', () => {
    for (const name of ['clean.png', 'exif-rotated.jpg']) {
      const real = readImageFixture(name)
      for (let length = 0; length < 400; length += 1) expect(() => readImageHeader(real.subarray(0, length))).not.toThrow()
    }
  })

  it('reports a BMP with an unknown info-header size as unsupported', () => {
    const odd = bmpHeaderBytes(10, 10).slice()
    new DataView(odd.buffer).setUint32(14, 99, true)
    expect(readImageHeader(odd)).toEqual({ kind: 'unsupported' })
  })
})
