import { UNUSED_IMAGES } from './imageDoubles'
import { NO_HANDWRITING, UNUSED_PREPARATION } from './imageSupport'
import type { Logger } from '../logger/logger'
import type { OcrReader } from '../importing/photos/ocrPort'
import { createHandlers } from '../ipc/handlers'
import { createSingleFlight } from '../shared/singleFlight'
import type { Handlers, ImportDependencies } from '../ipc/handlers'
import type { Result } from '../ipc/contract'
import type { TestStore } from './fixtures'

const unused = (name: string) => (): Promise<never> => Promise.reject(new Error(`${name} not used in these tests`))

const UNUSED_OCR: OcrReader = { recognizeImage: unused('ocr'), recognizePdfPage: unused('ocr'), ...UNUSED_PREPARATION }

export const UNUSED_IMPORTING: ImportDependencies = {
  clipboard: { readText: () => Promise.resolve(''), writeText: () => Promise.resolve() },
  filePicker: { pickPdf: unused('file picker'), pickPhotos: unused('file picker'), pickPicture: unused('file picker') },
  fileReader: { read: unused('file reader') },
  pdfExtractor: { extract: unused('pdf extractor') },
  ocr: UNUSED_OCR,
  ...NO_HANDWRITING,
  now: () => 0,
}

export function handlersOver(store: TestStore, logger: Logger): Handlers {
  let counter = 0
  return createHandlers({
    recipes: store.recipes,
    images: UNUSED_IMAGES,
    categories: store.categories,
    importing: UNUSED_IMPORTING,
    importGuard: createSingleFlight(),
    logger,
    newRequestId: () => `req-${++counter}`,
  })
}

export function failureOf<Value>(result: Result<Value>) {
  if (result.ok) throw new Error('expected a failed result')
  return result.error
}

export function valueOf<Value>(result: Result<Value>): Value {
  if (!result.ok) throw new Error(`expected success, got ${result.error.code}`)
  return result.value
}
