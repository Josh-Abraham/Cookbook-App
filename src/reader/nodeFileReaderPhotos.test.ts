import { closeSync, ftruncateSync, openSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OCR_LIMITS } from '../importing/photos/ocrLimits'
import { makeTempDirectory } from '../testSupport/fixtures'
import type { TempDirectory } from '../testSupport/fixtures'
import { createNodeFileReader } from './nodeFileReader'

let directory: TempDirectory

beforeEach(() => {
  directory = makeTempDirectory()
})

afterEach(() => {
  directory.remove()
})

function sparseFile(name: string, size: number): { readonly path: string } {
  const path = directory.file(name)
  const descriptor = openSync(path, 'w')
  ftruncateSync(descriptor, size)
  closeSync(descriptor)
  return { path }
}

describe('createNodeFileReader at the photo limit', () => {
  it('reads a file of exactly 25 MB', async () => {
    const result = await createNodeFileReader().read(sparseFile('exact.png', 25 * 1024 * 1024), OCR_LIMITS.maxImageBytes)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.bytes.byteLength).toBe(25 * 1024 * 1024)
  })

  it('refuses a file of 25 MB + 1 byte as too large', async () => {
    const result = await createNodeFileReader().read(sparseFile('over.png', 25 * 1024 * 1024 + 1), OCR_LIMITS.maxImageBytes)
    expect(result).toEqual({ ok: false, failure: 'too_large' })
  })
})
