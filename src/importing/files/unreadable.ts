import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import type { ErrorDefinition } from '../../errors/catalogue'
import { fileFailureCause, fileFailureReason } from './fileFailureReason'
import type { FileReadResult } from './fileReader'

export type UnreadableBuilder = (reason: string, cause?: unknown) => AppError

/** Builds the function that makes a catalogue error of the given kind with a reason the user can read. The cause may hold an error code, never a path. */
export function unreadableBuilder(definition: ErrorDefinition): UnreadableBuilder {
  return (reason, cause) => new AppError(definition, { params: { reason }, cause })
}

/** The catalogue error for a file that could not be read from disk; maxBytes names the size limit that applies. */
export function errorOfFileFailure(build: UnreadableBuilder, failed: Extract<FileReadResult, { ok: false }>, maxBytes: number): AppError {
  return build(fileFailureReason(failed.failure, maxBytes), fileFailureCause(failed.failure, failed.errorCode))
}

/** A reader failure that is a bug, not something the user caused. */
export function unexpectedFailure(errorName: string | undefined): AppError {
  return new AppError(ERRORS.INTERNAL_ERROR, { cause: { errorName: errorName ?? 'unknown' } })
}
