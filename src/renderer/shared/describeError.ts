import type { ApiError } from '../../ipc/contract'

/** The words to show a person for a failed call: the catalogue's user message when it has one. */
export function describeError(error: ApiError): string {
  return error.userMessage ?? error.message
}
