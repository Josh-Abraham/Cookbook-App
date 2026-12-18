import type { LogFields, Logger } from '../logger/logger'
import { serializeError } from '../logger/serializeError'
import { AppError } from './appError'
import { ERRORS } from './catalogue'

export interface FailureDetails {
  readonly operation: string
  readonly requestId: string
  readonly thrown: unknown
  readonly extraFields: LogFields
}

/** Anything outside the catalogue becomes INTERNAL_ERROR, with the original kept as the cause. */
export function toAppError(error: unknown): AppError {
  return error instanceof AppError ? error : new AppError(ERRORS.INTERNAL_ERROR, { cause: error })
}

/** Logs a failed operation once (error for 5xx, warn otherwise) and returns the catalogue error to report. */
export function logFailure(logger: Logger, details: FailureDetails): AppError {
  const { operation, requestId, thrown, extraFields } = details
  const error = toAppError(thrown)
  const fields = {
    requestId,
    operation,
    code: error.code,
    status: error.status,
    errorMessage: error.message,
    cause: serializeError(error.cause ?? thrown),
    ...extraFields,
  }
  if (error.status >= 500) logger.error('ipc call failed', fields)
  else logger.warn('ipc call rejected', fields)
  return error
}
