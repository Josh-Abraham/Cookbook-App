import { extractPdfText } from './pdf/extractPdfText'
import { prepareImage, preparePdfPage } from './preparePage'
import { envelopeSchema } from './readerProtocol'
import type { ReaderRequest } from './readerProtocol'
import { recognizeImage, recognizePdfPage } from './recognizeItem'
import { reencodeImage } from './reencodeImage'

const parentPort = process.parentPort

const BAD_REQUEST = { ok: false, failure: 'unexpected', errorName: 'BadRequest' } as const

function answerTo(request: ReaderRequest): Promise<unknown> {
  switch (request.kind) {
    case 'extractPdfText':
      return extractPdfText(request.bytes)
    case 'recognizeImage':
      return recognizeImage(request.bytes)
    case 'recognizePdfPage':
      return recognizePdfPage(request.bytes, request.pageNumber)
    case 'reencodeImage':
      return reencodeImage(request.bytes)
    case 'prepareImage':
      return prepareImage(request.bytes)
    case 'preparePdfPage':
      return preparePdfPage(request.bytes, request.pageNumber)
    default:
      return assertNever(request)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled reader request: ${String(value)}`)
}

function idOf(data: unknown): number | null {
  return typeof data === 'object' && data !== null && 'id' in data && typeof data.id === 'number' ? data.id : null
}

parentPort.on('message', (event) => {
  const parsed = envelopeSchema.safeParse(event.data)
  if (!parsed.success) {
    const id = idOf(event.data)
    if (id !== null) parentPort.postMessage({ id, reply: BAD_REQUEST })
    return
  }
  const { id, request } = parsed.data
  void answerTo(request).then((reply) => parentPort.postMessage({ id, reply }))
})
