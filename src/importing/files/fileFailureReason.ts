import type { FileFailure } from './fileReader'
import { assertNever } from '../assertNever'

/** The user-facing reason for a failed read; maxBytes names the size limit that was exceeded. */
export function fileFailureReason(failure: FileFailure, maxBytes: number): string {
  switch (failure) {
    case 'too_large':
      return `it is larger than ${maxBytes / (1024 * 1024)} MB`
    case 'changed':
      return 'the file changed while it was being read'
    case 'cannot_open':
    case 'not_a_file':
      return "the file couldn't be opened"
    default:
      return assertNever('file failure', failure)
  }
}

/** What to log with a failed read: a system error code, never a path. */
export function fileFailureCause(failure: FileFailure, errorCode: string | undefined): { readonly code: string } {
  return { code: errorCode ?? failure.toUpperCase() }
}
