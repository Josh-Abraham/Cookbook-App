export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'bmp'

/** What an image file's first bytes say, decided by magic bytes and never by file name. */
export type ImageHeader =
  | { readonly kind: 'image'; readonly format: ImageFormat; readonly width: number; readonly height: number }
  | { readonly kind: 'heic' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unreadable' }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const HEIC_BRANDS: ReadonlySet<string> = new Set(['heic', 'heix', 'mif1', 'msf1'])
const JPEG_STANDALONE_MARKERS: ReadonlySet<number> = new Set([0x01, 0xd8, 0xd9, ...Array.from({ length: 8 }, (_, index) => 0xd0 + index)])
const JPEG_NON_FRAME_MARKERS: ReadonlySet<number> = new Set([0xc4, 0xc8, 0xcc])
const JPEG_START_OF_SCAN = 0xda
const BMP_HEADER_SIZES: ReadonlySet<number> = new Set([12, 40, 52, 56, 64, 108, 124])

function startsWith(bytes: Uint8Array, signature: ReadonlyArray<number>, offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value)
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function image(format: ImageFormat, width: number, height: number): ImageHeader {
  return width > 0 && height > 0 ? { kind: 'image', format, width, height } : { kind: 'unreadable' }
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function pngHeader(bytes: Uint8Array): ImageHeader {
  if (bytes.length < 24 || asciiAt(bytes, 12, 4) !== 'IHDR') return { kind: 'unreadable' }
  const view = viewOf(bytes)
  return image('png', view.getUint32(16), view.getUint32(20))
}

function jpegHeader(bytes: Uint8Array): ImageHeader {
  const view = viewOf(bytes)
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return { kind: 'unreadable' }
    const marker = bytes[offset + 1] ?? 0
    if (marker === 0xff) {
      offset += 1
      continue
    }
    if (JPEG_STANDALONE_MARKERS.has(marker)) {
      offset += 2
      continue
    }
    if (marker === JPEG_START_OF_SCAN) return { kind: 'unreadable' }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && !JPEG_NON_FRAME_MARKERS.has(marker)
    if (isFrame) return offset + 9 <= bytes.length ? image('jpeg', view.getUint16(offset + 7), view.getUint16(offset + 5)) : { kind: 'unreadable' }
    offset += 2 + view.getUint16(offset + 2)
  }
  return { kind: 'unreadable' }
}

function webpHeader(bytes: Uint8Array): ImageHeader {
  if (bytes.length < 30) return { kind: 'unreadable' }
  const view = viewOf(bytes)
  switch (asciiAt(bytes, 12, 4)) {
    case 'VP8 ':
      return startsWith(bytes, [0x9d, 0x01, 0x2a], 23) ? image('webp', view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff) : { kind: 'unreadable' }
    case 'VP8L': {
      if (bytes[20] !== 0x2f) return { kind: 'unreadable' }
      const packed = view.getUint32(21, true)
      return image('webp', (packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1)
    }
    case 'VP8X':
      return image('webp', (view.getUint16(24, true) | ((bytes[26] ?? 0) << 16)) + 1, (view.getUint16(27, true) | ((bytes[29] ?? 0) << 16)) + 1)
    default:
      return { kind: 'unreadable' }
  }
}

function bmpHeader(bytes: Uint8Array): ImageHeader {
  if (bytes.length < 26) return { kind: 'unreadable' }
  const view = viewOf(bytes)
  const headerSize = view.getUint32(14, true)
  if (!BMP_HEADER_SIZES.has(headerSize)) return { kind: 'unsupported' }
  return headerSize === 12
    ? image('bmp', view.getUint16(18, true), view.getUint16(20, true))
    : image('bmp', Math.abs(view.getInt32(18, true)), Math.abs(view.getInt32(22, true)))
}

/** Identifies the format and reads the pixel dimensions from the header alone, without decoding. */
export function readImageHeader(bytes: Uint8Array): ImageHeader {
  if (startsWith(bytes, PNG_SIGNATURE)) return pngHeader(bytes)
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return jpegHeader(bytes)
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') return webpHeader(bytes)
  if (asciiAt(bytes, 0, 2) === 'BM') return bmpHeader(bytes)
  if (asciiAt(bytes, 4, 4) === 'ftyp' && HEIC_BRANDS.has(asciiAt(bytes, 8, 4))) return { kind: 'heic' }
  return { kind: 'unsupported' }
}
