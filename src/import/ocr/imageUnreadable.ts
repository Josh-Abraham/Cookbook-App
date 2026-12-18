import { ERRORS } from '../../errors/catalogue'
import type { AppError } from '../../errors/appError'
import type { FileReadResult } from '../files/fileReader'
import { assertNever } from '../files/assertNever'
import { errorOfFileFailure, unexpectedFailure, unreadableBuilder } from '../files/unreadable'
import { OCR_LIMITS } from './ocrLimits'

export const IMAGE_REASONS = {
  tooMany: `more than ${OCR_LIMITS.maxImages} photos were chosen`,
  heic: 'it is an iPhone HEIC photo; save it as JPEG and try again',
  unsupported: 'it is not a photo Cookbook can read',
  tooManyPixels: `it is more than ${OCR_LIMITS.maxMegapixels} megapixels`,
  tooSlow: 'it took too long to read',
  stopped: 'the photo reader stopped unexpectedly',
} as const

export type ImageFailureKind = 'undecodable' | 'unexpected'

/** IMPORT_IMAGE_UNREADABLE with a reason the user can read. The cause may hold an error code, never a path. */
export const imageUnreadable = unreadableBuilder(ERRORS.IMPORT_IMAGE_UNREADABLE)

/** The catalogue error for a photo file that could not be read from disk. */
export function errorOfImageFileFailure(failed: Extract<FileReadResult, { ok: false }>): AppError {
  return errorOfFileFailure(imageUnreadable, failed, OCR_LIMITS.maxImageBytes)
}

/** Translates what the reader reported for an image; an unexpected failure is a bug and becomes INTERNAL_ERROR. */
export function errorOfImageFailure(failure: ImageFailureKind, errorName: string | undefined): AppError {
  switch (failure) {
    case 'undecodable':
      return imageUnreadable(IMAGE_REASONS.unsupported, { errorName: errorName ?? 'unknown' })
    case 'unexpected':
      return unexpectedFailure(errorName)
    default:
      return assertNever('image failure', failure)
  }
}
