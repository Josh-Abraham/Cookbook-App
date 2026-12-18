import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../errors/appError'
import { deferred } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import { envelopeSchema } from './readerProtocol'
import type { ReaderRequest } from './readerProtocol'
import { createUtilityReader } from './utilityReader'
import type { ReaderWorker } from './utilityReader'

class FakeWorker implements ReaderWorker {
  killed = 0
  readonly sent: ReaderRequest[] = []
  readonly pending: Deferred<unknown>[] = []

  request(request: ReaderRequest): Promise<unknown> {
    this.sent.push(request)
    const reply = deferred<unknown>()
    this.pending.push(reply)
    return reply.promise
  }

  kill(): void {
    this.killed += 1
  }
}

let worker: FakeWorker
const ITEM_DEADLINE = 30_000
const BYTES = new Uint8Array([1, 2, 3])
const PNG = new Uint8Array([0x89, 0x50])

function reader() {
  return createUtilityReader({ spawn: () => worker, pdfDeadlineMs: 20_000, itemDeadlineMs: ITEM_DEADLINE, reencodeDeadlineMs: ITEM_DEADLINE })
}

async function failureOf(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
  throw new Error('expected a failure')
}

beforeEach(() => {
  worker = new FakeWorker()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('prepareImage and preparePdfPage through the utility reader', () => {
  it('asks for prepareImage and returns the PNG bytes', async () => {
    const pending = reader().prepareImage(BYTES)
    expect(worker.sent).toEqual([{ kind: 'prepareImage', bytes: BYTES }])
    worker.pending[0]?.resolve({ ok: true, bytes: PNG })
    expect(await pending).toEqual({ png: PNG })
  })

  it('asks for preparePdfPage with the page number and returns the PNG bytes', async () => {
    const pending = reader().preparePdfPage(BYTES, 4)
    expect(worker.sent).toEqual([{ kind: 'preparePdfPage', bytes: BYTES, pageNumber: 4 }])
    worker.pending[0]?.resolve({ ok: true, bytes: PNG })
    expect(await pending).toEqual({ png: PNG })
  })

  it('maps an undecodable photo to "not a photo" and a failed page to the PDF reasons', async () => {
    const photo = failureOf(reader().prepareImage(BYTES))
    worker.pending[0]?.resolve({ ok: false, failure: 'undecodable', errorName: 'Error' })
    expect((await photo).code).toBe('IMPORT_IMAGE_UNREADABLE')
    const page = failureOf(reader().preparePdfPage(BYTES, 1))
    worker.pending[1]?.resolve({ ok: false, failure: 'password', errorName: 'PasswordException' })
    const error = await page
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('password')
  })

  it('gives preparing a photo and a page the 30 second item deadline and says it took too long', async () => {
    const photo = failureOf(reader().prepareImage(BYTES))
    await vi.advanceTimersByTimeAsync(ITEM_DEADLINE)
    expect((await photo).message).toContain('took too long')
    expect(worker.killed).toBe(1)
    const page = failureOf(reader().preparePdfPage(BYTES, 1))
    await vi.advanceTimersByTimeAsync(ITEM_DEADLINE)
    expect((await page).message).toContain('took too long')
  })

  it('rejects a malformed reply as INTERNAL_ERROR', async () => {
    const pending = failureOf(reader().prepareImage(BYTES))
    worker.pending[0]?.resolve({ ok: true, bytes: 'not bytes' })
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })
})

describe('the reader protocol accepts the prepare requests', () => {
  it('parses prepareImage and preparePdfPage envelopes and rejects a page number of 0', () => {
    expect(envelopeSchema.safeParse({ id: 1, request: { kind: 'prepareImage', bytes: BYTES } }).success).toBe(true)
    expect(envelopeSchema.safeParse({ id: 1, request: { kind: 'preparePdfPage', bytes: BYTES, pageNumber: 2 } }).success).toBe(true)
    expect(envelopeSchema.safeParse({ id: 1, request: { kind: 'preparePdfPage', bytes: BYTES, pageNumber: 0 } }).success).toBe(false)
    expect(envelopeSchema.safeParse({ id: 1, request: { kind: 'preparePdfPage', bytes: BYTES } }).success).toBe(false)
  })
})
