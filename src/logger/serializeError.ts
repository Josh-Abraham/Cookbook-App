import { AppError } from '../errors/appError'

/** Turns any thrown value into loggable plain data. Only an AppError's message is kept: other errors can carry paths or user text, and stacks are never logged. */
export function serializeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  return {
    name: error.name,
    ...('code' in error && typeof error.code === 'string' ? { code: error.code } : {}),
    ...(error instanceof AppError ? { message: error.message } : {}),
    cause: serializeError(error.cause),
  }
}
