import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../errors/appError'
import type { PdfPage } from '../importing/pdf/pdfPage'
import { deferred } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import { pageOfLines, pdfHeaderBytes } from '../testSupport/pdfSupport'
import { createUtilityReader } from './utilityReader'
import type { ReaderWorker } from './utilityReader'

class FakeWorker implements ReaderWorker {
  killed = 0
  readonly requests: Deferred<unknown>[] = []
  constructor(readonly exit: () => void) {}

  request(): Promise<unknown> {
    const pending = deferred<unknown>()
    this.requests.push(pending)
    return pending.promise
  }

  kill(): void {
    this.killed += 1
  }

  crash(): void {
    this.exit()
    for (const pending of this.requests) pending.reject(new Error('Utility process exited with code 1 for /Users/someone/Secret Recipes.pdf'))
  }
}

let workers: FakeWorker[]

function spawn(onExit: () => void): FakeWorker {
  const worker = new FakeWorker(onExit)
  workers.push(worker)
  return worker
}

function extractor(deadlineMs = 20_000) {
  return createUtilityReader({ spawn, pdfDeadlineMs: deadlineMs, itemDeadlineMs: deadlineMs, reencodeDeadlineMs: deadlineMs })
}

function okReply(pages: ReadonlyArray<PdfPage> = [pageOfLines(['hello'])]): unknown {
  return { ok: true, pages }
}

function lastWorker(): FakeWorker {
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

beforeEach(() => {
  workers = []
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createUtilityReader PDF text extraction (A8, A9, A11)', () => {
  it('returns the pages from the worker', async () => {
    const pending = extractor().extract(pdfHeaderBytes())
    lastWorker().requests[0]?.resolve(okReply())
    expect(await pending).toEqual([pageOfLines(['hello'])])
  })

  it('reuses one worker for consecutive requests', async () => {
    const subject = extractor()
    const first = subject.extract(pdfHeaderBytes())
    lastWorker().requests[0]?.resolve(okReply())
    await first
    const second = subject.extract(pdfHeaderBytes())
    lastWorker().requests[1]?.resolve(okReply())
    await second
    expect(workers).toHaveLength(1)
  })

  it('kills the worker and reports "took too long" when the deadline fires', async () => {
    const pending = failureOf(extractor(20_000).extract(pdfHeaderBytes()))
    await vi.advanceTimersByTimeAsync(19_999)
    expect(lastWorker().killed).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    const error = await pending
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('took too long')
    expect(lastWorker().killed).toBe(1)
  })

  it('does not fire the deadline once the worker answered', async () => {
    const subject = extractor(1000)
    const pending = subject.extract(pdfHeaderBytes())
    lastWorker().requests[0]?.resolve(okReply())
    await pending
    await vi.advanceTimersByTimeAsync(5000)
    expect(lastWorker().killed).toBe(0)
  })

  it('starts a fresh worker after a timeout', async () => {
    const subject = extractor(1000)
    const timedOut = failureOf(subject.extract(pdfHeaderBytes()))
    await vi.advanceTimersByTimeAsync(1000)
    await timedOut
    const next = subject.extract(pdfHeaderBytes())
    expect(workers).toHaveLength(2)
    workers[1]?.requests[0]?.resolve(okReply())
    expect(await next).toHaveLength(1)
  })

  it('reports "stopped unexpectedly" when the worker crashes mid-request, with no path in the error', async () => {
    const pending = failureOf(extractor().extract(pdfHeaderBytes()))
    lastWorker().crash()
    const error = await pending
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain('stopped unexpectedly')
    expect(JSON.stringify([error.message, error.userMessage, error.cause])).not.toMatch(/Secret Recipes|\/Users/)
  })

  it('starts a fresh worker for the next call after a crash', async () => {
    const subject = extractor()
    const crashed = failureOf(subject.extract(pdfHeaderBytes()))
    lastWorker().crash()
    await crashed
    const next = subject.extract(pdfHeaderBytes())
    expect(workers).toHaveLength(2)
    workers[1]?.requests[0]?.resolve(okReply())
    expect(await next).toHaveLength(1)
  })

  it('starts a fresh worker after the worker exits while idle', async () => {
    const subject = extractor()
    const first = subject.extract(pdfHeaderBytes())
    lastWorker().requests[0]?.resolve(okReply())
    await first
    lastWorker().exit()
    const second = subject.extract(pdfHeaderBytes())
    expect(workers).toHaveLength(2)
    workers[1]?.requests[0]?.resolve(okReply())
    await second
  })

  it('does not forget a newer worker when an older worker reports its exit late', async () => {
    const subject = extractor(1000)
    const timedOut = failureOf(subject.extract(pdfHeaderBytes()))
    await vi.advanceTimersByTimeAsync(1000)
    await timedOut
    const second = subject.extract(pdfHeaderBytes())
    workers[0]?.exit()
    const third = subject.extract(pdfHeaderBytes())
    expect(workers).toHaveLength(2)
    workers[1]?.requests[0]?.resolve(okReply())
    await second
    workers[1]?.requests[1]?.resolve(okReply())
    await third
  })

  it('treats a reply that fails validation as INTERNAL_ERROR', async () => {
    const pending = failureOf(extractor().extract(pdfHeaderBytes()))
    lastWorker().requests[0]?.resolve({ ok: true, pages: [{ pageNumber: 'one', width: 1, height: 1, items: [] }] })
    const error = await pending
    expect(error.code).toBe('INTERNAL_ERROR')
  })

  it.each([undefined, null, 'text', { ok: 'yes' }, { ok: false, failure: 'exploded' }, { ok: true }])('treats the reply %j as INTERNAL_ERROR', async (reply) => {
    const pending = failureOf(extractor().extract(pdfHeaderBytes()))
    lastWorker().requests[0]?.resolve(reply)
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it('rejects an item with a non-numeric position', async () => {
    const pending = failureOf(extractor().extract(pdfHeaderBytes()))
    lastWorker().requests[0]?.resolve({ ok: true, pages: [{ pageNumber: 1, width: 1, height: 1, items: [{ text: 'a', x: '1', y: 1, width: 1, fontSize: 1 }] }] })
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it.each([
    ['password', 'password-protected'],
    ['damaged', 'damaged or is not a PDF'],
    ['too_many_pages', 'more than 30 pages'],
  ] as const)('translates the %s failure into IMPORT_PDF_UNREADABLE', async (failure, reason) => {
    const pending = failureOf(extractor().extract(pdfHeaderBytes()))
    lastWorker().requests[0]?.resolve({ ok: false, failure, errorName: 'SomeException' })
    const error = await pending
    expect(error.code).toBe('IMPORT_PDF_UNREADABLE')
    expect(error.message).toContain(reason)
  })

  it('translates an unexpected pdf.js failure into INTERNAL_ERROR', async () => {
    const pending = failureOf(extractor().extract(pdfHeaderBytes()))
    lastWorker().requests[0]?.resolve({ ok: false, failure: 'unexpected', errorName: 'TypeError' })
    expect((await pending).code).toBe('INTERNAL_ERROR')
  })

  it('shutdown kills the running worker and the next call starts a new one', async () => {
    const subject = extractor()
    const pending = subject.extract(pdfHeaderBytes())
    const first = lastWorker()
    subject.shutdown()
    expect(first.killed).toBe(1)
    first.requests[0]?.resolve(okReply())
    await pending.catch(() => undefined)
    const next = subject.extract(pdfHeaderBytes())
    expect(workers).toHaveLength(2)
    workers[1]?.requests[0]?.resolve(okReply())
    await next
  })

  it('shutdown with no worker does nothing', () => {
    expect(() => extractor().shutdown()).not.toThrow()
  })

  it('a spawn that throws surfaces as a rejected extract, not a hang', async () => {
    const subject = createUtilityReader({
      spawn: () => {
        throw new Error('fork failed')
      },
      pdfDeadlineMs: 1000,
      itemDeadlineMs: 1000,
      reencodeDeadlineMs: 1000,
    })
    await expect(subject.extract(pdfHeaderBytes())).rejects.toBeInstanceOf(Error)
  })
})
