import { createRequire } from 'node:module'
import { createWorker, OEM } from 'tesseract.js'
import { tesseractOptions } from './tesseractOptions'

export interface Recognition {
  readonly text: string
  readonly confidence: number
}

export interface Recognizer {
  recognize(image: Buffer): Promise<Recognition>
}

const options = tesseractOptions(createRequire(import.meta.url).resolve)

// The failed job's own promise rejects; without a handler tesseract.js also throws from its message listener, which would crash the process.
function ignoreRejectionAlreadyReportedByJob(): void {}

/** Starts an English LSTM tesseract worker, runs the work with it and always terminates it, so memory is released after each request. */
export async function withRecognizer<Result>(work: (recognizer: Recognizer) => Promise<Result>): Promise<Result> {
  const worker = await createWorker('eng', OEM.LSTM_ONLY, { ...options, errorHandler: ignoreRejectionAlreadyReportedByJob })
  try {
    return await work({
      async recognize(image) {
        const { data } = await worker.recognize(image)
        return { text: data.text, confidence: data.confidence }
      },
    })
  } finally {
    await worker.terminate()
  }
}
