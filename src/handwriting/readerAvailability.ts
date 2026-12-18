import { open, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { HandwritingAvailability } from '../import/ocr/handwritingReader'
import type { ReaderLocation } from './readerLocation'
import { GGUF_MAGIC, READER_MODEL_FILES } from './readerManifest'
import type { ReaderModelFile } from './readerManifest'

type FileState = 'ok' | 'missing' | 'damaged'

async function sizeOf(file: string): Promise<number | null> {
  try {
    const stats = await stat(file)
    return stats.isFile() ? stats.size : null
  } catch {
    return null
  }
}

async function startsWithMagic(file: string): Promise<boolean> {
  const handle = await open(file, 'r')
  try {
    const head = Buffer.alloc(GGUF_MAGIC.length)
    const { bytesRead } = await handle.read(head, 0, head.length, 0)
    return bytesRead === head.length && head.toString('latin1') === GGUF_MAGIC
  } finally {
    await handle.close()
  }
}

async function modelFileState(folder: string, model: ReaderModelFile): Promise<FileState> {
  const file = join(folder, model.name)
  const size = await sizeOf(file)
  if (size === null) return 'missing'
  if (size !== model.bytes) return 'damaged'
  try {
    return (await startsWithMagic(file)) ? 'ok' : 'damaged'
  } catch {
    return 'damaged'
  }
}

/** Cheap startup check, no hashing: the executable and both model files are there at their expected sizes, and the models start with the GGUF magic. */
export async function checkReaderAvailable(location: ReaderLocation | null): Promise<HandwritingAvailability> {
  if (location === null) return { kind: 'unavailable', reason: 'unsupported_platform' }
  const executableSize = await sizeOf(location.executable)
  if (executableSize === null) return { kind: 'unavailable', reason: 'files_missing' }
  const states = await Promise.all(READER_MODEL_FILES.map((model) => modelFileState(location.folder, model)))
  if (states.includes('missing')) return { kind: 'unavailable', reason: 'files_missing' }
  if (states.includes('damaged') || executableSize !== location.platform.executableBytes) return { kind: 'unavailable', reason: 'files_damaged' }
  return { kind: 'available' }
}
