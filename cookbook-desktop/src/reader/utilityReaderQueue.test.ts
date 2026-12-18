import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../errors/appError'
import { deferred } from '../testSupport/importSupport'
import type { Deferred } from '../testSupport/importSupport'
import { recognizedItem } from '../testSupport/imageSupport'
import type { ReaderRequest } from './readerProtocol'
import { createUtilityReader } from './utilityReader'
import type { ReaderWorker } from './utilityReader'

class FakeWorker implements ReaderWorker {
  killed = 0
  readonly sent: ReaderRequest[] = []
  readonly replies: Deferred<unknown>[] = []
  constructor(readonly exit: () => void) {}

  request(request: ReaderRequest): Promise<unknown> {
    this.sent.push(request)
    const reply = deferred<unknown>()
    this.replies.push(reply)
    return reply.promise
  }

  kill(): void {
    this.killed += 1
  }

  crash(): void {
    this.exit()
    for (const reply of this.replies) reply.reject(new Error('exited while reading /Users/someone/Secret Recipes/card.jpg'))
  }
}

const PDF_DEADLINE = 20_000
const ITEM_DEADLINE = 30_000
const REENCODE_DEADLINE = 1_000

let workers: FakeWorker[]

const spawn = (onExit: () => void): FakeWorker => {
  const worker = new FakeWorker(onExit)
  workers.push(worker)
  return worker
}

function reader() {
  return createUtilityReader({ spawn, pdfDeadlineMs: PDF_DEADLINE, itemDeadlineMs: ITEM_DEADLINE, reencodeDeadlineMs: REENCODE_DEADLINE })
}

function bytesOf(...values: number[]): Uint8Array {
  return Uint8Array.from(values)
}

const okBytes = (...values: number[]) => ({ ok: true, bytes: bytesOf(...values) })

async function settled(promise: Promise<unknown>): Promise<AppError | 'resolved'> {
  try {
    await promise
    return 'resolved'
  } catch (error: unknown) {
    if (error instanceof AppError) return error
    throw error
  }
}

function workerAt(index: number): FakeWorker {
  const worker = workers[index]
  if (worker === undefined) throw new Error(`worker ${index} was never started`)
  return worker
}

function replyTo(worker: FakeWorker, index: number, reply: unknown): void {
  worker.replies[index]?.resolve(reply)
}

beforeEach(() => {
  workers = []
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('reencode request', () => {
  it('sends a reencodeImage request and returns the clean bytes', async () => {
    const pending = reader().reencode(bytesOf(1, 2))
    expect(workerAt(0).sent).toEqual([{ kind: 'reencodeImage', bytes: bytesOf(1, 2) }])
    replyTo(workerAt(0), 0, okBytes(9, 9))
    expect([...(await pending)]).toEqual([9, 9])
  })

  it('maps an undecodable reply to IMPORT_IMAGE_UNREADABLE', async () => {
    const pending = settled(reader().reencode(bytesOf(1)))
    replyTo(workerAt(0), 0, { ok: false, failure: 'undecodable', errorName: 'Error' })
    expect(await pending).toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
  })

  it('maps an unexpected reply to INTERNAL_ERROR and a malformed reply to INTERNAL_ERROR', async () => {
    const unexpected = settled(reader().reencode(bytesOf(1)))
    replyTo(workerAt(0), 0, { ok: false, failure: 'unexpected', errorName: 'Error' })
    expect(await unexpected).toMatchObject({ code: 'INTERNAL_ERROR' })
    const malformed = settled(reader().reencode(bytesOf(1)))
    replyTo(workerAt(1), 0, { ok: true, bytes: 'not bytes' })
    expect(await malformed).toMatchObject({ code: 'INTERNAL_ERROR' })
  })

  it('uses its own deadline, shorter than the item deadline, and kills the process on timeout', async () => {
    const pending = settled(reader().reencode(bytesOf(1)))
    await vi.advanceTimersByTimeAsync(REENCODE_DEADLINE - 1)
    expect(workerAt(0).killed).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
    expect(workerAt(0).killed).toBe(1)
  })

  it('a crash leaves no path in the error', async () => {
    const pending = settled(reader().reencode(bytesOf(1)))
    workerAt(0).crash()
    const error = await pending
    expect(JSON.stringify(error instanceof AppError ? [error.message, error.cause, error.userMessage] : [])).not.toMatch(/Users|Secret|card\.jpg/)
  })
})

describe('queue', () => {
  it('sends one request at a time, in the order they were made, across kinds', async () => {
    const subject = reader()
    const first = subject.recognizeImage(bytesOf(1))
    const second = subject.reencode(bytesOf(2))
    const third = subject.recognizePdfPage(bytesOf(3), 1)
    const worker = workerAt(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.sent.map((request) => request.kind)).toEqual(['recognizeImage'])
    replyTo(worker, 0, { ok: true, item: recognizedItem() })
    await first
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.sent.map((request) => request.kind)).toEqual(['recognizeImage', 'reencodeImage'])
    replyTo(worker, 1, okBytes(2))
    await second
    await vi.advanceTimersByTimeAsync(0)
    expect(worker.sent.map((request) => request.kind)).toEqual(['recognizeImage', 'reencodeImage', 'recognizePdfPage'])
    replyTo(worker, 2, { ok: true, item: recognizedItem() })
    await third
    expect(workers).toHaveLength(1)
  })

  it('starts each deadline when the request begins running, not when it was queued', async () => {
    const subject = reader()
    const first = subject.reencode(bytesOf(1))
    const second = subject.reencode(bytesOf(2))
    await vi.advanceTimersByTimeAsync(800)
    replyTo(workerAt(0), 0, okBytes(1))
    await first
    await vi.advanceTimersByTimeAsync(800)
    expect(workerAt(0).killed).toBe(0)
    replyTo(workerAt(0), 1, okBytes(2))
    expect([...(await second)]).toEqual([2])
  })

  it('still times out a queued request that then runs too long', async () => {
    const subject = reader()
    const first = subject.reencode(bytesOf(1))
    const second = settled(subject.reencode(bytesOf(2)))
    replyTo(workerAt(0), 0, okBytes(1))
    await first
    await vi.advanceTimersByTimeAsync(REENCODE_DEADLINE)
    expect(await second).toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
  })

  it('after a timeout the queued requests run on a fresh process, in order', async () => {
    const subject = reader()
    const slow = settled(subject.reencode(bytesOf(1)))
    const second = subject.reencode(bytesOf(2))
    const third = subject.reencode(bytesOf(3))
    await vi.advanceTimersByTimeAsync(REENCODE_DEADLINE)
    expect(await slow).toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
    expect(workerAt(0).killed).toBe(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(workers).toHaveLength(2)
    expect(workerAt(1).sent).toEqual([{ kind: 'reencodeImage', bytes: bytesOf(2) }])
    replyTo(workerAt(1), 0, okBytes(2))
    await second
    await vi.advanceTimersByTimeAsync(0)
    expect(workerAt(1).sent.map((request) => request.bytes)).toEqual([bytesOf(2), bytesOf(3)])
    replyTo(workerAt(1), 1, okBytes(3))
    await third
    expect(workerAt(0).sent).toHaveLength(1)
  })

  it('after a crash the queued request runs on a fresh process', async () => {
    const subject = reader()
    const crashed = settled(subject.reencode(bytesOf(1)))
    const queued = subject.reencode(bytesOf(2))
    workerAt(0).crash()
    expect(await crashed).toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
    await vi.advanceTimersByTimeAsync(0)
    expect(workers).toHaveLength(2)
    replyTo(workerAt(1), 0, okBytes(2))
    expect([...(await queued)]).toEqual([2])
  })

  it('a request made after the queue has drained runs at once', async () => {
    const subject = reader()
    const first = subject.reencode(bytesOf(1))
    replyTo(workerAt(0), 0, okBytes(1))
    await first
    const later = subject.reencode(bytesOf(2))
    expect(workerAt(0).sent).toHaveLength(2)
    replyTo(workerAt(0), 1, okBytes(2))
    await later
  })

  it('a failed request does not block the ones behind it', async () => {
    const subject = reader()
    const failing = settled(subject.reencode(bytesOf(1)))
    const next = subject.reencode(bytesOf(2))
    replyTo(workerAt(0), 0, { ok: false, failure: 'undecodable', errorName: 'Error' })
    expect(await failing).toMatchObject({ code: 'IMPORT_IMAGE_UNREADABLE' })
    await vi.advanceTimersByTimeAsync(0)
    replyTo(workerAt(0), 1, okBytes(2))
    expect([...(await next)]).toEqual([2])
    expect(workers).toHaveLength(1)
  })
})
