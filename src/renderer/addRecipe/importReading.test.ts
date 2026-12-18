import { afterEach, describe, expect, it } from 'vitest'
import type { Api, ApiError, FileImportResult, Result } from '../../ipc/contract'
import type { FileImportOutcome, PasteImportResult, RecipeDraft } from '../../importing'
import { readRecipe } from './importReading'

const draft: RecipeDraft = { title: 'Pie', totalTime: '', yield: '', ingredients: ['apple'], instructions: ['bake'], notes: '' }
const pasted: PasteImportResult = { kind: 'complete', draft, source: 'text' }
const fileOutcome: FileImportOutcome = { kind: 'complete', draft, readVia: 'text', handwritingReader: 'not_needed' }

function stubApi(recipes: Partial<Api['recipes']>) {
  Object.defineProperty(globalThis, 'window', { value: { api: { recipes } }, configurable: true, writable: true })
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window')
})

const fail = (error: ApiError): Result<never> => ({ ok: false, error })

describe('readRecipe', () => {
  it('turns a pasted import into its draft with the paste notice', async () => {
    stubApi({ importFromClipboard: async () => ({ ok: true, value: pasted }) })
    expect(await readRecipe('paste')).toEqual({ kind: 'imported', draft, notice: 'Imported from copied text.' })
  })

  it('turns a PDF import into its draft', async () => {
    const result: Result<FileImportResult> = { ok: true, value: { kind: 'imported', outcome: fileOutcome } }
    stubApi({ importFromPdf: async () => result })
    expect(await readRecipe('pdf')).toEqual({ kind: 'imported', draft, notice: null })
  })

  it.each(['pdf', 'photos'] as const)('reports a cancelled %s dialog as cancelled', async (source) => {
    const cancelled: Result<FileImportResult> = { ok: true, value: { kind: 'cancelled' } }
    stubApi({ importFromPdf: async () => cancelled, importFromPhotos: async () => cancelled })
    expect(await readRecipe(source)).toEqual({ kind: 'cancelled' })
  })

  it('fails with the user message when the catalogue gave one', async () => {
    stubApi({ importFromPhotos: async () => fail({ code: 'X', message: 'tech', userMessage: 'Try another photo.' }) })
    expect(await readRecipe('photos')).toEqual({ kind: 'failed', text: 'Try another photo.' })
  })

  it('fails with the plain message when there is no user message', async () => {
    stubApi({ importFromClipboard: async () => fail({ code: 'X', message: 'tech' }) })
    expect(await readRecipe('paste')).toEqual({ kind: 'failed', text: 'tech' })
  })
})
