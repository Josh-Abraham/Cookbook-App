import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../errors/appError'
import type { RecognizedItem } from '../importing/photos/ocrPort'
import { recognizedItem } from '../testSupport/imageSupport'
import { deferred } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import { createUtilityReader } from './utilityReader'
import type { ReaderWorker } from './utilityReader'
import type { ReaderRequest } from './readerProtocol'

class FakeWorker implements ReaderWorker {
  killed = 0
  readonly sent: ReaderRequest[] = []
  readonly pending: Deferred<unknown>[] = []
  constructor(readonly exit: () => void) {}

  request(request: ReaderRequest): Promise<unknown> {
    this.sent.push(request)
    const reply = deferred<unknown>()
    this.pending.push(reply)
    return reply.promise
  }

  kill(): void {
    this.killed += 1
  }

  crash(): void {
    this.exit()
    for (const reply of this.pending) reply.reject(new Error('exited with code 1 while reading /Users/someone/Secret Recipes/card.jpg'))
  }

  answer(index: number, reply: unknown): void {
    this.pending[index]?.resolve(reply)
  }
}

let workers: FakeWorker[]

const spawn = (onExit: () => void): FakeWorker => {
  const worker = new FakeWorker(onExit)
  workers.push(worker)
  return worker
}

const PDF_DEADLINE = 20_000
const ITEM_DEADLINE = 30_000
const BYTES = new Uint8Array([1, 2, 3])

function reader() {
  return createUtilityReader({ spawn, pdfDeadlineMs: PDF_DEADLINE, itemDeadlineMs: ITEM_DEADLINE, reencodeDeadlineMs: ITEM_DEADLINE })
}

function current(): FakeWorker {
  const worker = workers.at(-1)
  if (worker === undefined) throw new Error('no worker was started')
  return worker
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

const itemReply = (item: RecognizedItem = recognizedItem({ text: 'hello' })) => ({ ok: true, item })

beforeEach(() => {
  workers = []
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createUtilityReader image requests', () => {
  it('sends the bytes as a recognizeImage request and returns the item', async () => {
    const pending = reader().recognizeImage(BYTES)
    expect(current().sent).toEqual([{ kind: 'recognizeImage', bytes: BYTES }])
    current().answer(0, itemReply())
    expect(await pending).toEqual(recognizedItem({ text: 'hello' }))
  })

  it('sends a page request with the page number', async () => {
    const pending = reader().recognizePdfPage(BYTES, 7)
    expect(current().sent).toEqual([{ kind: 'recognizePdfPage', bytes: BYTES, pageNumber: 7 }])
    current().answer(0, itemReply())
    await pending
  })

  it('gives one photo 30 seconds, kills the process at 30 seconds and says it took too long', async () => {
    const pending = failureOf(reader().recognizeImage(BYTES))
    await vi.advanceTimersByTimeAsync(ITEM_DEADLINE - 1)
    expect(current().killed).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    const error = await pending
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('took too long')
    expect(current().killed).toBe(1)
  })

  it('gives one scanned page 30 seconds, not the 20 seconds of text extraction', async () => {
    const pending = failureOf(reader().recognizePdfPage(BYTES, 1))
    await vi.advanceTimersByTimeAsync(PDF_DEADLINE + 1000)
    expect(current().killed).toBe(0)
    await vi.advanceTimersByTimeAsync(ITEM_DEADLINE - PDF_DEADLINE - 1000)
    const error = await pending
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('took too long')
    expect(current().killed).toBe(1)
  })

  it('keeps 20 seconds for PDF text extraction', async () => {
    const pending = failureOf(reader().extract(BYTES))
    await vi.advanceTimersByTimeAsync(PDF_DEADLINE)
    expect((await pending).message).toContain('took too long')
    expect(current().killed).toBe(1)
  })

  it('restarts the deadline for each item: two photos of 25 seconds each both succeed', async () => {
    const subject = reader()
    const first = subject.recognizeImage(BYTES)
    await vi.advanceTimersByTimeAsync(25_000)
    current().answer(0, itemReply())
    await first
    const second = subject.recognizeImage(BYTES)
    await vi.advanceTimersByTimeAsync(25_000)
    current().answer(1, itemReply())
    await second
    expect(workers).toHaveLength(1)
    expect(current().killed).toBe(0)
  })

  it('starts a fresh process for the next photo after one timed out, and for the next import', async () => {
    const subject = reader()
    const slow = failureOf(subject.recognizeImage(BYTES))
    await vi.advanceTimersByTimeAsync(ITEM_DEADLINE)
    await slow
    const next = subject.recognizeImage(BYTES)
    expect(workers).toHaveLength(2)
    workers[1]?.answer(0, itemReply())
    await next
    const another = subject.recognizeImage(BYTES)
    expect(workers).toHaveLength(2)
    workers[1]?.answer(1, itemReply())
    await another
  })

  it('does not fire the deadline after the item was answered', async () => {
    const pending = reader().recognizeImage(BYTES)
    current().answer(0, itemReply())
    await pending
    await vi.advanceTimersByTimeAsync(ITEM_DEADLINE * 3)
    expect(current().killed).toBe(0)
  })
})

describe('createUtilityReader crashes and failures', () => {
  it('reports "stopped" with no path when the process dies mid-photo, and starts a fresh process next time', async () => {
    const subject = reader()
    const pending = failureOf(subject.recognizeImage(BYTES))
    current().crash()
    const error = await pending
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('stopped unexpectedly')
    expect(JSON.stringify([error.message, error.userMessage, error.cause])).not.toMatch(/Secret Recipes|\/Users/)
    const next = subject.recognizeImage(BYTES)
    expect(workers).toHaveLength(2)
    workers[1]?.answer(0, itemReply())
    await next
  })

  it('reports "stopped" as a PDF error when the process dies mid-page', async () => {
    const pending = failureOf(reader().recognizePdfPage(BYTES, 2))
    current().crash()
    const error = await pending
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('stopped unexpectedly')
  })

  it('maps an image that cannot be decoded to "not a photo", never to INTERNAL_ERROR', async () => {
    const pending = failureOf(reader().recognizeImage(BYTES))
    current().answer(0, { ok: false, failure: 'undecodable', errorName: 'Error' })
    const error = await pending
    expect(error.code).toBe('IMPORT_IMAGE_UNREADABLE')
    expect(error.message).toContain('it is not a photo Cookbook can read')
  })

  it('maps an unexpected recognition failure to INTERNAL_ERROR', async () => {
    const pending = failureOf(reader().recognizeImage(BYTES))
    current().answer(0, { ok: false, failure: 'unexpected', errorName: 'TypeError' })
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it.each([
    ['password', 'password-protected'],
    ['damaged', 'damaged or is not a PDF'],
    ['too_many_pages', 'more than 30 pages'],
  ] as const)('maps a %s page render failure to IMPORT_PDF_UNREADABLE', async (failure, reason) => {
    const pending = failureOf(reader().recognizePdfPage(BYTES, 1))
    current().answer(0, { ok: false, failure, errorName: 'X' })
    const error = await pending
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain(reason)
  })

  it('maps an unexpected page render failure to INTERNAL_ERROR', async () => {
    const pending = failureOf(reader().recognizePdfPage(BYTES, 1))
    current().answer(0, { ok: false, failure: 'unexpected', errorName: 'X' })
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it.each([
    undefined,
    null,
    'text',
    { ok: true },
    { ok: true, item: { text: 'x' } },
    { ok: true, item: { text: 1, confidence: 1, passes: 1, prepareMs: 1, ocrMs: 1 } },
    { ok: false, failure: 'password' },
    { ok: false, failure: 'exploded' },
  ])('treats the image reply %j as INTERNAL_ERROR', async (reply) => {
    const pending = failureOf(reader().recognizeImage(BYTES))
    current().answer(0, reply)
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it('does not accept an image failure kind on a PDF page reply', async () => {
    const pending = failureOf(reader().recognizePdfPage(BYTES, 1))
    current().answer(0, { ok: false, failure: 'undecodable' })
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it('shutdown kills the process that is reading a photo', async () => {
    const subject = reader()
    const pending = subject.recognizeImage(BYTES)
    subject.shutdown()
    expect(current().killed).toBe(1)
    current().answer(0, itemReply())
    await pending.catch(() => undefined)
  })
})
