import { assertNever } from '../files/assertNever'
import { readImageHeader } from '../files/imageHeader'
import { IMAGE_REASONS, imageUnreadable } from './imageUnreadable'
import { OCR_LIMITS } from './ocrLimits'

/** Refuses a file that is not a JPEG, PNG, WebP or BMP, or whose header promises more pixels than the limit, before anything decodes it. */
export function assertImportablePhoto(bytes: Uint8Array): void {
  const header = readImageHeader(bytes)
  switch (header.kind) {
    case 'heic':
      throw imageUnreadable(IMAGE_REASONS.heic)
    case 'unsupported':
    case 'unreadable':
      throw imageUnreadable(IMAGE_REASONS.unsupported)
    case 'image':
      if (header.width * header.height > OCR_LIMITS.maxMegapixels * 1_000_000) throw imageUnreadable(IMAGE_REASONS.tooManyPixels)
      return
    default:
      return assertNever('image header', header)
  }
}
