import { closeSync, fsyncSync, openSync, writeFileSync } from 'node:fs'

/** Creates a new file with these bytes and flushes it to disk before returning. */
export function writeFileDurably(path: string, bytes: Uint8Array): void {
  const descriptor = openSync(path, 'wx')
  try {
    writeFileSync(descriptor, bytes)
    fsyncSync(descriptor)
  } finally {
    closeSync(descriptor)
  }
}

/** Flushes an existing file's contents to disk. */
export function flushFile(path: string): void {
  const descriptor = openSync(path, 'r+')
  try {
    fsyncSync(descriptor)
  } finally {
    closeSync(descriptor)
  }
}
