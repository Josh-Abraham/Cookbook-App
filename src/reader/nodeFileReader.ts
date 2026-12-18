import { open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import type { FileReader, FileReadResult } from '../import/files/fileReader'

function errorCodeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown'
}

async function readFully(handle: FileHandle, buffer: Buffer): Promise<number> {
  let total = 0
  while (total < buffer.length) {
    const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total)
    if (bytesRead === 0) break
    total += bytesRead
  }
  return total
}

async function readHandle(handle: FileHandle, maxBytes: number): Promise<FileReadResult> {
  const stats = await handle.stat()
  if (!stats.isFile()) return { ok: false, failure: 'not_a_file' }
  if (stats.size > maxBytes) return { ok: false, failure: 'too_large' }
  const buffer = Buffer.alloc(stats.size + 1)
  const total = await readFully(handle, buffer)
  if (total > stats.size) return { ok: false, failure: 'changed' }
  return { ok: true, bytes: buffer.subarray(0, total) }
}

/** Opens the file, checks its size on the open handle, and reads from that same handle so it cannot grow past the limit unnoticed. */
export function createNodeFileReader(): FileReader {
  return {
    async read(file, maxBytes) {
      let handle: FileHandle
      try {
        handle = await open(file.path, 'r')
      } catch (error: unknown) {
        return { ok: false, failure: 'cannot_open', errorCode: errorCodeOf(error) }
      }
      try {
        return await readHandle(handle, maxBytes)
      } catch (error: unknown) {
        return { ok: false, failure: 'cannot_open', errorCode: errorCodeOf(error) }
      } finally {
        await handle.close()
      }
    },
  }
}
