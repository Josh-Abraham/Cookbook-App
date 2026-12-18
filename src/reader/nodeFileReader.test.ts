import { chmodSync, closeSync, openSync, ftruncateSync, writeFileSync, mkdirSync } from 'node:fs'
import type * as FsPromises from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../errors/appError'
import { PDF_LIMITS } from '../importing/pdf/pdfLimits'
import { errorOfPdfFileFailure } from '../importing/pdf/pdfUnreadable'
import { makeTempDirectory } from '../testSupport/fixtures'
import type { TempDirectory } from '../testSupport/fixtures'

interface HandleHook {
  statSize: (real: number) => number
  afterStat: () => void
}

const hook: HandleHook = vi.hoisted(() => ({ statSize: (real: number) => real, afterStat: () => undefined }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof FsPromises>()
  return {
    ...original,
    open: async (...args: Parameters<typeof original.open>) => {
      const handle = await original.open(...args)
      return new Proxy(handle, {
        get(target, property) {
          if (property === 'stat') {
            return async () => {
              const stats = await target.stat()
              const reported = hook.statSize(stats.size)
              hook.afterStat()
              return new Proxy(stats, { get: (inner, key) => (key === 'size' ? reported : Reflect.get(inner, key) as unknown) })
            }
          }
          const value: unknown = Reflect.get(target, property)
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
    },
  }
})

import { createNodeFileReader } from './nodeFileReader'

let directory: TempDirectory

beforeEach(() => {
  directory = makeTempDirectory()
  hook.statSize = (real) => real
  hook.afterStat = () => undefined
})

afterEach(() => {
  directory.remove()
})

function sparseFile(name: string, bytes: number): string {
  const path = directory.file(name)
  const descriptor = openSync(path, 'w')
  ftruncateSync(descriptor, bytes)
  closeSync(descriptor)
  return path
}

async function bytesOf(path: string): Promise<Uint8Array> {
  const result = await createNodeFileReader().read({ path }, PDF_LIMITS.maxBytes)
  if (!result.ok) throw new Error(`expected the read to succeed, got ${result.failure}`)
  return result.bytes
}

async function failureOf(path: string): Promise<AppError> {
  const result = await createNodeFileReader().read({ path }, PDF_LIMITS.maxBytes)
  if (result.ok) throw new Error('expected the read to fail')
  return errorOfPdfFileFailure(result)
}

describe('createNodeFileReader (A10, A12)', () => {
  it('reads the bytes of a normal file', async () => {
    const path = directory.file('a.pdf')
    writeFileSync(path, '%PDF-1.4 hello')
    const bytes = await bytesOf(path)
    expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.4 hello')
  })

  it('reads an empty file as zero bytes', async () => {
    const path = directory.file('empty.pdf')
    writeFileSync(path, '')
    expect((await bytesOf(path)).byteLength).toBe(0)
  })

  it('accepts a file of exactly 20 MB', async () => {
    const bytes = await bytesOf(sparseFile('exact.pdf', PDF_LIMITS.maxBytes))
    expect(bytes.byteLength).toBe(PDF_LIMITS.maxBytes)
  })

  it('rejects a file of 20 MB + 1 byte as too large', async () => {
    const error = await failureOf(sparseFile('over.pdf', PDF_LIMITS.maxBytes + 1))
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('larger than 20 MB')
  })

  it('rejects a file that grew after it was measured, rather than returning more than it measured', async () => {
    const path = directory.file('grows.pdf')
    writeFileSync(path, 'x'.repeat(100))
    hook.statSize = () => 50
    const error = await failureOf(path)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('changed while')
  })

  it('does not read beyond the limit when a file measured at the limit has grown', async () => {
    const path = sparseFile('grows-at-limit.pdf', PDF_LIMITS.maxBytes + 5_000_000)
    hook.statSize = () => PDF_LIMITS.maxBytes
    const error = await failureOf(path)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
  })

  it('accepts a file that shrank after it was measured only by returning what was read', async () => {
    const path = directory.file('shrinks.pdf')
    writeFileSync(path, 'x'.repeat(10))
    hook.statSize = () => 20
    const bytes = await bytesOf(path)
    expect(bytes.byteLength).toBe(10)
  })

  it('turns a missing file into IMPORT_PDF_UNREADABLE whose cause is only the error code', async () => {
    const path = directory.file('secret-name-recipes.pdf')
    const error = await failureOf(path)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain("couldn't be opened")
    expect(error.cause).toEqual({ code: 'ENOENT' })
    expect(JSON.stringify([error.message, error.userMessage, error.cause])).not.toMatch(/secret-name|cookbook-test/)
  })

  it('turns an unreadable file into IMPORT_PDF_UNREADABLE with code EACCES and no path', async () => {
    const path = directory.file('locked.pdf')
    writeFileSync(path, '%PDF-')
    chmodSync(path, 0o000)
    const error = await failureOf(path)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.cause).toEqual({ code: 'EACCES' })
    expect(JSON.stringify(error)).not.toMatch(/locked\.pdf/)
  })

  it('refuses a directory without leaking its path', async () => {
    const path = directory.file('folder')
    mkdirSync(path)
    const error = await failureOf(path)
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(JSON.stringify([error.message, error.cause])).not.toContain('folder')
  })
})
