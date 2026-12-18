import type { z } from 'zod'
import { AppError } from '../errors/appError'
import { ERRORS } from '../errors/catalogue'
import { errorOfImageFailure, IMAGE_REASONS, imageUnreadable } from '../import/ocr/imageUnreadable'
import type { OcrReader } from '../import/ocr/ocrPort'
import { errorOfFailure, pdfUnreadable, UNREADABLE_REASONS } from '../import/pdf/pdfUnreadable'
import type { PdfTextExtractor } from '../import/pdf/pdfTextExtractor'
import type { ImageReencoder } from '../images/imageReencoder'
import { extractReplySchema, imageReplySchema, pdfPageReplySchema, preparedImageReplySchema, preparedPdfPageReplySchema, reencodeReplySchema } from './readerProtocol'
import type { ReaderRequest } from './readerProtocol'
import { raceDeadline } from './raceDeadline'
import type { DeadlineResult } from './raceDeadline'

/** One utility process that runs pdf.js and OCR. request() rejects if the process exits before it answers. */
export interface ReaderWorker {
  request(request: ReaderRequest): Promise<unknown>
  kill(): void
}

export interface UtilityReaderOptions {
  /** Starts a fresh worker; the worker calls onExit once, when its process has gone. */
  readonly spawn: (onExit: () => void) => ReaderWorker
  readonly pdfDeadlineMs: number
  /** The deadline for one image or one scanned page, not for a whole import. */
  readonly itemDeadlineMs: number
  /** The deadline for re-encoding one picture for storage. */
  readonly reencodeDeadlineMs: number
}

export interface UtilityReader extends PdfTextExtractor, OcrReader, ImageReencoder {
  shutdown(): void
}

interface FailureErrors {
  stopped(cause: unknown): AppError
  tooSlow(): AppError
}

const PDF_ERRORS: FailureErrors = {
  stopped: (cause) => pdfUnreadable(UNREADABLE_REASONS.stopped, cause),
  tooSlow: () => pdfUnreadable(UNREADABLE_REASONS.tooSlow),
}

const IMAGE_ERRORS: FailureErrors = {
  stopped: (cause) => imageUnreadable(IMAGE_REASONS.stopped, cause),
  tooSlow: () => imageUnreadable(IMAGE_REASONS.tooSlow),
}

function parsed<Schema extends z.ZodType>(schema: Schema, raw: unknown): z.output<Schema> {
  const result = schema.safeParse(raw)
  if (!result.success) throw new AppError(ERRORS.INTERNAL_ERROR, { cause: { errorName: 'BadReaderReply' } })
  return result.data
}

/**
 * Runs requests in one worker process, one at a time in the order they were made, each with a deadline that starts when it begins running.
 * A timeout or crash kills the worker; the next request, queued or new, starts a new one.
 */
export function createUtilityReader(options: UtilityReaderOptions): UtilityReader {
  let current: ReaderWorker | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let waiting = 0

  const stop = (): void => {
    const worker = current
    current = null
    worker?.kill()
  }

  const workerForRequest = (): ReaderWorker => {
    if (current !== null) return current
    const started: ReaderWorker = options.spawn(() => {
      if (current === started) current = null
    })
    current = started
    return started
  }

  const askNow = async (request: ReaderRequest, deadlineMs: number, errors: FailureErrors): Promise<unknown> => {
    const worker = workerForRequest()
    let outcome: DeadlineResult<unknown>
    try {
      outcome = await raceDeadline(worker.request(request), deadlineMs)
    } catch (error: unknown) {
      stop()
      throw errors.stopped({ errorName: error instanceof Error ? error.name : 'unknown' })
    }
    if (outcome.timedOut) {
      stop()
      throw errors.tooSlow()
    }
    return outcome.value
  }

  const ask = (request: ReaderRequest, deadlineMs: number, errors: FailureErrors): Promise<unknown> => {
    const start = (): Promise<unknown> =>
      askNow(request, deadlineMs, errors).finally(() => {
        waiting -= 1
      })
    const run = waiting === 0 ? start() : queue.then(start)
    waiting += 1
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  return {
    async extract(bytes) {
      const reply = parsed(extractReplySchema, await ask({ kind: 'extractPdfText', bytes }, options.pdfDeadlineMs, PDF_ERRORS))
      if (!reply.ok) throw errorOfFailure(reply.failure, reply.errorName)
      return reply.pages
    },
    async recognizeImage(bytes) {
      const reply = parsed(imageReplySchema, await ask({ kind: 'recognizeImage', bytes }, options.itemDeadlineMs, IMAGE_ERRORS))
      if (!reply.ok) throw errorOfImageFailure(reply.failure, reply.errorName)
      return reply.item
    },
    async recognizePdfPage(bytes, pageNumber) {
      const reply = parsed(pdfPageReplySchema, await ask({ kind: 'recognizePdfPage', bytes, pageNumber }, options.itemDeadlineMs, PDF_ERRORS))
      if (!reply.ok) throw errorOfFailure(reply.failure, reply.errorName)
      return reply.item
    },
    async prepareImage(bytes) {
      const reply = parsed(preparedImageReplySchema, await ask({ kind: 'prepareImage', bytes }, options.itemDeadlineMs, IMAGE_ERRORS))
      if (!reply.ok) throw errorOfImageFailure(reply.failure, reply.errorName)
      return { png: reply.bytes }
    },
    async preparePdfPage(bytes, pageNumber) {
      const reply = parsed(preparedPdfPageReplySchema, await ask({ kind: 'preparePdfPage', bytes, pageNumber }, options.itemDeadlineMs, PDF_ERRORS))
      if (!reply.ok) throw errorOfFailure(reply.failure, reply.errorName)
      return { png: reply.bytes }
    },
    async reencode(bytes) {
      const reply = parsed(reencodeReplySchema, await ask({ kind: 'reencodeImage', bytes }, options.reencodeDeadlineMs, IMAGE_ERRORS))
      if (!reply.ok) throw errorOfImageFailure(reply.failure, reply.errorName)
      return reply.bytes
    },
    shutdown: stop,
  }
}
