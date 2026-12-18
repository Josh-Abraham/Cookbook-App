import { readFileSync } from 'node:fs'
import type { PickedFile } from '../importing/files/filePicker'
import type { FileReader, FileReadResult } from '../importing/files/fileReader'
import type { HandwritingAvailability, HandwritingReader } from '../importing/handwriting/handwritingReader'
import type { OcrReader, RecognizedItem } from '../importing/photos/ocrPort'

export function readImageFixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../importing/fixtures/images/${name}`, import.meta.url)))
}

function uint32(value: number, littleEndian: boolean): number[] {
  const view = new DataView(new ArrayBuffer(4))
  view.setUint32(0, value, littleEndian)
  return [...new Uint8Array(view.buffer)]
}

function uint16(value: number, littleEndian: boolean): number[] {
  const view = new DataView(new ArrayBuffer(2))
  view.setUint16(0, value, littleEndian)
  return [...new Uint8Array(view.buffer)]
}

const ascii = (text: string): number[] => [...text].map((character) => character.charCodeAt(0))

/** The first bytes of a PNG: signature and IHDR claiming this size. There is no pixel data, so only a header reader can use it. */
export function pngHeaderBytes(width: number, height: number): Uint8Array {
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...uint32(13, false), ...ascii('IHDR'), ...uint32(width, false), ...uint32(height, false), 8, 2, 0, 0, 0])
}

/** A JPEG that is only SOI, an APP0 segment and a baseline start-of-frame claiming this size. */
export function jpegHeaderBytes(width: number, height: number, marker = 0xc0): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, ...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
    0xff, marker, 0x00, 0x11, 8, ...uint16(height, false), ...uint16(width, false), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
  ])
}

export type WebpKind = 'lossy' | 'lossless' | 'extended'

/** A WebP container that holds only the chunk header that carries the dimensions. */
export function webpHeaderBytes(kind: WebpKind, width: number, height: number): Uint8Array {
  const prefix = [...ascii('RIFF'), ...uint32(40, true), ...ascii('WEBP')]
  switch (kind) {
    case 'lossy':
      return Uint8Array.from([...prefix, ...ascii('VP8 '), ...uint32(20, true), 0, 0, 0, 0x9d, 0x01, 0x2a, ...uint16(width, true), ...uint16(height, true), 0, 0, 0, 0])
    case 'lossless': {
      const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)
      return Uint8Array.from([...prefix, ...ascii('VP8L'), ...uint32(10, true), 0x2f, ...uint32(packed >>> 0, true), 0, 0, 0, 0, 0])
    }
    case 'extended': {
      const widthMinusOne = width - 1
      const heightMinusOne = height - 1
      return Uint8Array.from([
        ...prefix, ...ascii('VP8X'), ...uint32(10, true), 0, 0, 0, 0,
        widthMinusOne & 255, (widthMinusOne >> 8) & 255, (widthMinusOne >> 16) & 255,
        heightMinusOne & 255, (heightMinusOne >> 8) & 255, (heightMinusOne >> 16) & 255,
      ])
    }
  }
}

/** A BMP with a BITMAPINFOHEADER and no pixel data. A negative height means rows are stored top-down. */
export function bmpHeaderBytes(width: number, height: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(54))
  view.setUint8(0, 0x42)
  view.setUint8(1, 0x4d)
  view.setUint32(10, 54, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 24, true)
  return new Uint8Array(view.buffer)
}

/** A complete 2x2 24-bit BMP that a decoder can open. */
export function tinyBmpBytes(): Uint8Array {
  const header = bmpHeaderBytes(2, 2)
  const view = new DataView(header.buffer)
  view.setUint32(34, 16, true)
  view.setUint32(2, 54 + 16, true)
  const pixels = new Uint8Array(16).fill(0xff)
  return Uint8Array.from([...header, ...pixels])
}

export function heicBytes(brand: string): Uint8Array {
  return Uint8Array.from([0, 0, 0, 24, ...ascii('ftyp'), ...ascii(brand), 0, 0, 0, 0, ...ascii('mif1'), ...ascii('heic')])
}

/** The JPEG with an EXIF APP1 segment that carries only this orientation tag (1 to 8). */
export function withExifOrientation(jpeg: Uint8Array, orientation: number): Uint8Array {
  const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]
  const exif = [...ascii('Exif'), 0, 0, ...tiff]
  const length = exif.length + 2
  return Uint8Array.from([...jpeg.subarray(0, 2), 0xff, 0xe1, (length >> 8) & 255, length & 255, ...exif, ...jpeg.subarray(2)])
}

export function recognizedItem(overrides: Partial<RecognizedItem> = {}): RecognizedItem {
  return { text: '', confidence: 90, passes: 1, prepareMs: 1, ocrMs: 1, ...overrides }
}

export interface PhotoFileReader extends FileReader {
  readonly reads: Array<{ readonly file: PickedFile; readonly maxBytes: number }>
}

/** A reader that serves bytes by path and records every read; an unknown path cannot be opened. */
export function readerOfFiles(files: Readonly<Record<string, Uint8Array>>): PhotoFileReader {
  const reads: PhotoFileReader['reads'] = []
  return {
    reads,
    read(file, maxBytes): Promise<FileReadResult> {
      reads.push({ file, maxBytes })
      const bytes = files[file.path]
      return Promise.resolve(bytes === undefined ? { ok: false, failure: 'cannot_open', errorCode: 'ENOENT' } : { ok: true, bytes })
    },
  }
}

const unusedPreparation = (): Promise<never> => Promise.reject(new Error('page preparation is not used in these tests'))

/** The OcrReader methods that feed the handwriting reader, for tests that never reach it. */
export const UNUSED_PREPARATION: Pick<OcrReader, 'prepareImage' | 'preparePdfPage'> = {
  prepareImage: unusedPreparation,
  preparePdfPage: unusedPreparation,
}

/** Import dependencies for tests that do not exercise the handwriting reader: it is unavailable and never called. */
export const NO_HANDWRITING: { readonly handwriting: HandwritingReader; readonly handwritingAvailability: HandwritingAvailability } = {
  handwriting: { read: () => Promise.reject(new Error('the handwriting reader is not used in these tests')) },
  handwritingAvailability: { kind: 'unavailable', reason: 'files_missing' },
}

export interface RecordingOcr extends OcrReader {
  readonly images: Uint8Array[]
  readonly pages: number[]
}

/** An OCR stub whose answer for each image is chosen by the bytes it was given. */
export function recordingOcr(imageAnswer: (bytes: Uint8Array, index: number) => RecognizedItem, pageAnswer: (pageNumber: number) => RecognizedItem = () => recognizedItem()): RecordingOcr {
  const images: Uint8Array[] = []
  const pages: number[] = []
  return {
    ...UNUSED_PREPARATION,
    images,
    pages,
    recognizeImage(bytes) {
      images.push(bytes)
      return Promise.resolve(imageAnswer(bytes, images.length - 1))
    },
    recognizePdfPage(_bytes, pageNumber) {
      pages.push(pageNumber)
      return Promise.resolve(pageAnswer(pageNumber))
    },
  }
}
