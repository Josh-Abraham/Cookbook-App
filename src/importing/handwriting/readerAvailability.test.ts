import { mkdir, mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkReaderAvailable } from './readerAvailability'
import { locateReader } from './readerLocation'
import type { ReaderLocation } from './readerLocation'
import { READER_MODEL, READER_PROJECTOR } from './readerManifest'

let root: string
let location: ReaderLocation

async function sparseFile(path: string, bytes: number, head = 'GGUF'): Promise<void> {
  const handle = await open(path, 'w')
  try {
    await handle.truncate(bytes)
    await handle.write(head, 0, 'latin1')
  } finally {
    await handle.close()
  }
}

async function installAll(): Promise<void> {
  await mkdir(location.folder, { recursive: true })
  await sparseFile(location.executable, location.platform.executableBytes, '\u007fELF')
  await sparseFile(join(location.folder, READER_MODEL.name), READER_MODEL.bytes)
  await sparseFile(join(location.folder, READER_PROJECTOR.name), READER_PROJECTOR.bytes)
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'reader-availability-'))
  const located = locateReader({ isPackaged: false, resourcesPath: '/unused', projectRoot: root, platform: 'darwin', arch: 'arm64' })
  if (located === null) throw new Error('darwin-arm64 must have a pinned reader')
  location = located
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('checkReaderAvailable', () => {
  it('is unsupported_platform without a location', async () => {
    expect(await checkReaderAvailable(null)).toEqual({ kind: 'unavailable', reason: 'unsupported_platform' })
  })

  it('is available when the executable and both models are there at their sizes with the GGUF magic', async () => {
    await installAll()
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'available' })
  })

  it('is files_missing when the reader folder does not exist', async () => {
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_missing' })
  })

  it('is files_missing without the executable', async () => {
    await installAll()
    await rm(location.executable)
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_missing' })
  })

  it.each([READER_MODEL.name, READER_PROJECTOR.name])('is files_missing without %s', async (name) => {
    await installAll()
    await rm(join(location.folder, name))
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_missing' })
  })

  it.each([
    [READER_MODEL, 1],
    [READER_MODEL, -1],
    [READER_PROJECTOR, 1],
    [READER_PROJECTOR, -1],
  ])('is files_damaged when a model has a size off by %s (case %#)', async (model, delta) => {
    await installAll()
    await sparseFile(join(location.folder, model.name), model.bytes + delta)
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_damaged' })
  })

  it.each([READER_MODEL, READER_PROJECTOR])('is files_damaged when a model has the right size but not the GGUF magic', async (model) => {
    await installAll()
    await sparseFile(join(location.folder, model.name), model.bytes, 'GGUX')
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_damaged' })
  })

  it('does not accept a lower-case magic', async () => {
    await installAll()
    await sparseFile(join(location.folder, READER_MODEL.name), READER_MODEL.bytes, 'gguf')
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_damaged' })
  })

  it('is files_damaged when the executable has the wrong size', async () => {
    await installAll()
    await sparseFile(location.executable, location.platform.executableBytes + 1)
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_damaged' })
  })

  it('treats a directory in place of a model as missing', async () => {
    await installAll()
    await rm(join(location.folder, READER_MODEL.name))
    await mkdir(join(location.folder, READER_MODEL.name))
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_missing' })
  })

  it('treats a directory in place of the executable as missing', async () => {
    await installAll()
    await rm(location.executable)
    await mkdir(location.executable)
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'unavailable', reason: 'files_missing' })
  })

  it('does not hash: a model with the right size, the magic and different content is still available', async () => {
    await installAll()
    const handle = await open(join(location.folder, READER_MODEL.name), 'r+')
    try {
      await handle.write('tampered', 100, 'latin1')
    } finally {
      await handle.close()
    }
    expect(await checkReaderAvailable(location)).toEqual({ kind: 'available' })
  })
})
