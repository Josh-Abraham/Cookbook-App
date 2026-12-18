import { existsSync, lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '../errors/appError'
import { imageFileName } from '../images/imageFiles'
import { capturingLogger } from '../testSupport/fixtures'
import type { CapturingLogger } from '../testSupport/fixtures'
import { imageIdNumbered, imageSandbox } from '../testSupport/imageFolderSupport'
import type { ImageSandbox } from '../testSupport/imageFolderSupport'
import { createFsImageStore } from './fsImageStore'

let sandbox: ImageSandbox
let logger: CapturingLogger
let nextId: number

beforeEach(() => {
  sandbox = imageSandbox()
  logger = capturingLogger()
  nextId = 100
})
afterEach(() => {
  sandbox.directory.remove()
})

function store() {
  return createFsImageStore({ folders: sandbox.folders, newId: () => imageIdNumbered(nextId++), logger })
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error: unknown) {
    if (error instanceof AppError) return error.code
    throw error
  }
  throw new Error('expected a failure')
}

const A = imageIdNumbered(1)
const B = imageIdNumbered(2)

describe('stage', () => {
  it('writes the bytes into staged/ under the new token, creating the folders', async () => {
    const token = await store().stage(new Uint8Array([9, 8, 7]))
    expect(token).toBe(imageIdNumbered(100))
    expect([...readFileSync(join(sandbox.folders.staged, imageFileName(token)))]).toEqual([9, 8, 7])
  })

  it('never overwrites an existing staged file', async () => {
    sandbox.put('staged', imageIdNumbered(100), new Uint8Array([5]))
    expect(await codeOf(store().stage(new Uint8Array([1])))).toBe('IMAGE_STORAGE_FAILURE')
    expect([...readFileSync(join(sandbox.folders.staged, imageFileName(imageIdNumbered(100))))]).toEqual([5])
  })

  it('reports a write failure as IMAGE_STORAGE_FAILURE without the path in the error', async () => {
    writeFileSync(sandbox.folders.stored, 'not a folder')
    const failure = await store().stage(new Uint8Array([1])).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(AppError)
    expect(JSON.stringify(failure instanceof AppError ? [failure.message, failure.cause] : [])).not.toContain(sandbox.directory.path)
    expect(failure).toMatchObject({ code: 'IMAGE_STORAGE_FAILURE' })
  })
})

describe('promote', () => {
  it('moves the staged file into storage', async () => {
    sandbox.put('staged', A)
    expect(await store().promote(A)).toBe('promoted')
    expect(sandbox.has('stored', A)).toBe(true)
    expect(sandbox.has('staged', A)).toBe(false)
  })

  it('creates the storage folder when it does not exist yet', async () => {
    sandbox.put('staged', A)
    await store().promote(A)
    expect(existsSync(sandbox.folders.stored)).toBe(true)
  })

  it('is idempotent: staged gone but already stored answers already_promoted', async () => {
    sandbox.put('stored', A)
    expect(await store().promote(A)).toBe('already_promoted')
    expect(sandbox.has('stored', A)).toBe(true)
  })

  it('promoting twice in a row answers promoted then already_promoted', async () => {
    sandbox.put('staged', A)
    const subject = store()
    expect(await subject.promote(A)).toBe('promoted')
    expect(await subject.promote(A)).toBe('already_promoted')
  })

  it('is RECIPE_IMAGE_INVALID when the picture is neither staged nor stored', async () => {
    expect(await codeOf(store().promote(A))).toBe('RECIPE_IMAGE_INVALID')
  })
})

describe('remove', () => {
  it('deletes the stored file', async () => {
    sandbox.put('stored', A)
    await store().remove(A)
    expect(sandbox.has('stored', A)).toBe(false)
  })

  it('succeeds when the file is already gone', async () => {
    await expect(store().remove(A)).resolves.toBeUndefined()
  })

  it('leaves a staged picture with the same id alone', async () => {
    sandbox.put('staged', A)
    await store().remove(A)
    expect(sandbox.has('staged', A)).toBe(true)
  })

  it('reports any other failure as IMAGE_STORAGE_FAILURE', async () => {
    mkdirSync(join(sandbox.folders.stored, imageFileName(A)), { recursive: true })
    expect(await codeOf(store().remove(A))).toBe('IMAGE_STORAGE_FAILURE')
  })
})

describe('serial queue', () => {
  it('runs promote, remove and cleanup in the order they were asked', async () => {
    sandbox.put('staged', A)
    const subject = store()
    const results = await Promise.all([subject.promote(A), subject.remove(A), subject.cleanup(new Set([A]))])
    expect(results[0]).toBe('promoted')
    expect(sandbox.has('stored', A)).toBe(false)
  })

  it('a cleanup asked before a promote clears the staged file first, so the promote is refused', async () => {
    sandbox.put('staged', A)
    const subject = store()
    const cleaned = subject.cleanup(new Set())
    const promoted = codeOf(subject.promote(A))
    await cleaned
    expect(await promoted).toBe('RECIPE_IMAGE_INVALID')
  })

  it('a promote asked before a cleanup finishes first, so cleanup sees the stored file', async () => {
    sandbox.put('staged', A)
    const subject = store()
    const promoted = subject.promote(A)
    const cleaned = subject.cleanup(new Set())
    await promoted
    expect(await cleaned).toMatchObject({ deleted: 1 })
    expect(sandbox.has('stored', A)).toBe(false)
  })

  it('keeps working after one queued operation fails', async () => {
    sandbox.put('staged', B)
    const subject = store()
    const failing = codeOf(subject.promote(A))
    const following = subject.promote(B)
    expect(await failing).toBe('RECIPE_IMAGE_INVALID')
    expect(await following).toBe('promoted')
  })
})

describe('cleanup', () => {
  it('empties staged/', async () => {
    sandbox.put('staged', A)
    sandbox.put('staged', B)
    expect(await store().cleanup(new Set())).toMatchObject({ stagedCleared: 2 })
    expect(sandbox.has('staged', A) || sandbox.has('staged', B)).toBe(false)
  })

  it('deletes unreferenced stored pictures and keeps referenced ones', async () => {
    sandbox.put('stored', A)
    sandbox.put('stored', B)
    const summary = await store().cleanup(new Set([A]))
    expect(summary).toMatchObject({ deleted: 1 })
    expect(sandbox.has('stored', A)).toBe(true)
    expect(sandbox.has('stored', B)).toBe(false)
  })

  it('with unknown references (zero recipes) deletes nothing but still empties staged', async () => {
    sandbox.put('stored', A)
    sandbox.put('staged', B)
    expect(await store().cleanup(null)).toEqual({ stagedCleared: 1, deleted: 0 })
    expect(sandbox.has('stored', A)).toBe(true)
    expect(sandbox.has('staged', B)).toBe(false)
  })

  it('works when none of the folders exist', async () => {
    expect(await store().cleanup(new Set())).toEqual({ stagedCleared: 0, deleted: 0 })
  })

  it('skips folders inside the picture folders', async () => {
    mkdirSync(join(sandbox.folders.staged, 'nested'), { recursive: true })
    mkdirSync(join(sandbox.folders.stored, 'extra'), { recursive: true })
    expect(await store().cleanup(new Set())).toEqual({ stagedCleared: 0, deleted: 0 })
    expect(existsSync(join(sandbox.folders.staged, 'nested'))).toBe(true)
    expect(existsSync(join(sandbox.folders.stored, 'extra'))).toBe(true)
  })

  it.skipIf(process.platform === 'win32')('never follows or touches symlinks', async () => {
    const outside = join(sandbox.directory.path, 'outside.jpg')
    writeFileSync(outside, 'secret')
    mkdirSync(sandbox.folders.staged, { recursive: true })
    const stagedLink = join(sandbox.folders.staged, imageFileName(A))
    const storedLink = join(sandbox.folders.stored, imageFileName(B))
    symlinkSync(outside, stagedLink)
    symlinkSync(outside, storedLink)
    expect(await store().cleanup(new Set())).toEqual({ stagedCleared: 0, deleted: 0 })
    for (const link of [stagedLink, storedLink]) expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(readFileSync(outside, 'utf8')).toBe('secret')
  })
})
