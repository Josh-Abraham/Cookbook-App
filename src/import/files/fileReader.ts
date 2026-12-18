import type { PickedFile } from './filePicker'

export type FileFailure = 'too_large' | 'cannot_open' | 'changed' | 'not_a_file'

/** What a read reports; failures are plain data and never name the file. errorCode is a system error code such as ENOENT. */
export type FileReadResult =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly failure: FileFailure; readonly errorCode?: string }

/** Reads a picked file from one open handle, refusing anything over maxBytes. */
export interface FileReader {
  read(file: PickedFile, maxBytes: number): Promise<FileReadResult>
}
