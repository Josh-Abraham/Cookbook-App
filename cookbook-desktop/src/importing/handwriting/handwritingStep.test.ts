import { describe, expect, it } from 'vitest'
import { AppError } from '../../errors/appError'
import { ERRORS } from '../../errors/catalogue'
import { recognizedItem } from '../../testSupport/imageSupport'
import { createStageTimer } from '../stageTimer'
import { createHandwritingStep, needsHandwritingReader } from './handwritingStep'
import type { HandwritingAvailability, HandwritingReader, PreparedImage } from './handwritingReader'
import type { RecognizedItem } from '../photos/ocrPort'

const GOOD_TEXT = 'a'.repeat(100)
const MODEL_TEXT = '4 cups flour\n1/2 cup oil\nBake at 375° until golden brown.'
const AVAILABLE: HandwritingAvailability = { kind: 'available' }
const PNG: PreparedImage = { png: Uint8Array.from([1, 2, 3]) }
const TOO_SLOW = new AppError(ERRORS.IMPORT_IMAGE_UNREADABLE)

type Answer = (call: number) => Promise<{ readonly text: string; readonly durationMs: number }>

interface Harness {
  readonly step: ReturnType<typeof createHandwritingStep>
  readonly stages: ReturnType<typeof createStageTimer>
  readonly calls: PreparedImage[]
  prepared: number
}

function harness(answer: Answer, availability: HandwritingAvailability = AVAILABLE): Harness {
  const calls: PreparedImage[] = []
  const reader: HandwritingReader = {
    read(image) {
      calls.push(image)
      return answer(calls.length)
    },
  }
  const stages = createStageTimer(() => 0)
  return { step: createHandwritingStep({ reader, availability, stages, tooSlow: () => TOO_SLOW }), stages, calls, prepared: 0 }
}

const reads = (text: string, durationMs = 10): Answer => () => Promise.resolve({ text, durationMs })

async function improve(h: Harness, item: RecognizedItem): Promise<RecognizedItem> {
  return h.step.improve(item, () => {
    h.prepared += 1
    return Promise.resolve(PNG)
  })
}

const poor = (text = 'x'): RecognizedItem => recognizedItem({ text, confidence: 20 })

async function failureOf(work: Promise<unknown>): Promise<unknown> {
  try {
    await work
  } catch (error: unknown) {
    return error
  }
  throw new Error('expected a failure')
}

describe('routing thresholds', () => {
  it.each([
    [59, GOOD_TEXT, true],
    [59.9, GOOD_TEXT, true],
    [60, GOOD_TEXT, false],
    [90, 'a'.repeat(99), true],
    [90, 'a'.repeat(100), false],
    [90, `${'a'.repeat(99)}${' \n\t'.repeat(40)}`, true],
    [90, '', true],
    [0, '', true],
  ])('confidence %s with %j characters routes to the model: %s', (confidence, text, routed) => {
    expect(needsHandwritingReader(recognizedItem({ confidence, text }))).toBe(routed)
  })

  it('does not call the reader or prepare the page for a good item', async () => {
    const h = harness(reads(MODEL_TEXT))
    const item = recognizedItem({ text: GOOD_TEXT, confidence: 60 })
    expect(await improve(h, item)).toBe(item)
    expect(h.calls).toHaveLength(0)
    expect(h.prepared).toBe(0)
    expect(h.step.summary()).toEqual({ reader: 'not_needed', pages: 0, durationMs: 0, skipped: 0 })
  })
})

describe('choosing the text', () => {
  it('uses the model text for a routed item and keeps the other fields', async () => {
    const h = harness(reads(MODEL_TEXT))
    const result = await improve(h, recognizedItem({ text: 'garbage', confidence: 23, passes: 3, prepareMs: 7, ocrMs: 9 }))
    expect(result).toEqual({ text: MODEL_TEXT, confidence: 23, passes: 3, prepareMs: 7, ocrMs: 9 })
    expect(h.calls).toEqual([PNG])
  })

  it('uses the model text even when tesseract had more characters', async () => {
    const h = harness(reads('2 eggs'))
    const result = await improve(h, recognizedItem({ text: 'noise '.repeat(40), confidence: 30 }))
    expect(result.text).toBe('2 eggs')
  })

  it('normalizes the model text', async () => {
    const h = harness(reads('$\\textcircled{1}$ Mix\n$\\textcircled{2}$ Bake at 375$^\\circ$F'))
    expect((await improve(h, poor())).text).toBe('1. Mix\n2. Bake at 375°F')
  })

  it('collapses repeated lines in the model text', async () => {
    const h = harness(reads('flour\nflour\nflour\neggs'))
    expect((await improve(h, poor())).text).toBe('flour\neggs')
  })

  it.each([
    ['an empty answer', ''],
    ['whitespace only', ' \n\t '],
    ['markup that normalizes to nothing', '| --- |\n**\n<br>'],
    ['a fenced empty answer', '\n```markdown\n\n```\n\n\n'],
  ])('keeps tesseract text when the model gave %s', async (_name, text) => {
    const h = harness(reads(text))
    const item = poor('tesseract text')
    expect(await improve(h, item)).toBe(item)
  })

  it('keeps tesseract text when the model text is only noise lines', async () => {
    const h = harness(reads('https://www.example.com/recipes/pea-soup\nhttps://www.example.com/print'))
    const item = poor('tesseract text')
    expect((await improve(h, item)).text).toBe('tesseract text')
  })

  it('keeps tesseract text when the model looped, and counts the page as tried, not used', async () => {
    const h = harness(reads(`${'4 cups flour\n'.repeat(12)}`))
    const item = poor('tesseract text')
    expect(await improve(h, item)).toBe(item)
    expect(h.step.summary()).toMatchObject({ reader: 'tried', pages: 1 })
  })

  it('judges the loop on the raw output, before repeats collapse', async () => {
    const h = harness(reads(`eggs\n${'flour\n'.repeat(10)}`))
    const item = poor('tesseract text')
    expect(await improve(h, item)).toBe(item)
  })

  it('accepts model text whose last 10 lines hold three distinct lines', async () => {
    const h = harness(reads(`fish\neggs\n${'flour\n'.repeat(8)}`))
    expect((await improve(h, poor())).text).toBe('fish\neggs\nflour')
  })
})

describe('the summary', () => {
  it('sums pages and durations and records the handwriting stage', async () => {
    const h = harness((call) => Promise.resolve({ text: MODEL_TEXT, durationMs: call * 100 }))
    await improve(h, poor())
    await improve(h, poor())
    expect(h.step.summary()).toEqual({ reader: 'used', pages: 2, durationMs: 300, skipped: 0 })
    expect(h.stages.durations().handwriting).toBe(300)
  })

  it('says unavailable when a routed item could not be read because the availability check failed', async () => {
    const h = harness(reads(MODEL_TEXT), { kind: 'unavailable', reason: 'files_missing' })
    const item = poor('tesseract text')
    expect(await improve(h, item)).toBe(item)
    expect(h.calls).toHaveLength(0)
    expect(h.prepared).toBe(0)
    expect(h.step.summary()).toEqual({ reader: 'unavailable', pages: 0, durationMs: 0, skipped: 0 })
  })

  it('says not_needed, not unavailable, when nothing was routed and the reader is unavailable', async () => {
    const h = harness(reads(MODEL_TEXT), { kind: 'unavailable', reason: 'files_damaged' })
    await improve(h, recognizedItem({ text: GOOD_TEXT, confidence: 90 }))
    expect(h.step.summary().reader).toBe('not_needed')
  })

  it('says unavailable when the reader fails to run, and stops calling it for the rest of the import', async () => {
    const h = harness(() => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE)))
    const first = poor('one')
    const second = poor('two')
    expect(await improve(h, first)).toBe(first)
    expect(await improve(h, second)).toBe(second)
    expect(h.calls).toHaveLength(1)
    expect(h.step.summary()).toEqual({ reader: 'unavailable', pages: 0, durationMs: 0, skipped: 0 })
  })

  it('says used when a page was read before the reader stopped running', async () => {
    const h = harness((call) => (call === 1 ? Promise.resolve({ text: MODEL_TEXT, durationMs: 5 }) : Promise.reject(new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE))))
    await improve(h, poor())
    const second = poor('two')
    expect(await improve(h, second)).toBe(second)
    expect(h.step.summary()).toMatchObject({ reader: 'used', pages: 1 })
  })

  it('does not spend budget on an unavailable read', async () => {
    const h = harness(() => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_UNAVAILABLE)))
    for (let index = 0; index < 7; index += 1) await improve(h, poor())
    expect(h.step.summary().skipped).toBe(0)
  })
})

describe('the budget of 5 pages', () => {
  it('reads 5 routed items, leaves the 6th and 7th to tesseract and counts them skipped', async () => {
    const h = harness(reads(MODEL_TEXT))
    const results: RecognizedItem[] = []
    const items = Array.from({ length: 7 }, (_, index) => poor(`tesseract ${index}`))
    for (const item of items) results.push(await improve(h, item))
    expect(results.slice(0, 5).map((result) => result.text)).toEqual(Array(5).fill(MODEL_TEXT))
    expect(results[5]).toBe(items[5])
    expect(results[6]).toBe(items[6])
    expect(h.calls).toHaveLength(5)
    expect(h.prepared).toBe(5)
    expect(h.step.summary()).toMatchObject({ reader: 'used', pages: 5, skipped: 2 })
  })

  it('does not spend budget or count skipped on items that are read well', async () => {
    const h = harness(reads(MODEL_TEXT))
    for (let index = 0; index < 10; index += 1) await improve(h, recognizedItem({ text: GOOD_TEXT, confidence: 95 }))
    for (let index = 0; index < 5; index += 1) await improve(h, poor())
    expect(h.step.summary()).toMatchObject({ pages: 5, skipped: 0 })
  })

  it('spends budget on a page whose model text was rejected', async () => {
    const h = harness(reads(''))
    for (let index = 0; index < 6; index += 1) await improve(h, poor())
    expect(h.step.summary()).toMatchObject({ pages: 5, skipped: 1 })
  })

  it('exactly 5 routed items produce no skipped count', async () => {
    const h = harness(reads(MODEL_TEXT))
    for (let index = 0; index < 5; index += 1) await improve(h, poor())
    expect(h.step.summary().skipped).toBe(0)
  })
})

describe('failures', () => {
  it('turns a too-slow read into the import error', async () => {
    const h = harness(() => Promise.reject(new AppError(ERRORS.HANDWRITING_READER_TOO_SLOW)))
    expect(await failureOf(improve(h, poor()))).toBe(TOO_SLOW)
  })

  it('lets a crash through unchanged', async () => {
    const crash = new AppError(ERRORS.INTERNAL_ERROR)
    const h = harness(() => Promise.reject(crash))
    expect(await failureOf(improve(h, poor()))).toBe(crash)
  })

  it('lets a failure to prepare the page through and does not count a page', async () => {
    const h = harness(reads(MODEL_TEXT))
    const broken = new AppError(ERRORS.IMPORT_IMAGE_UNREADABLE)
    const error = await failureOf(h.step.improve(poor(), () => Promise.reject(broken)))
    expect(error).toBe(broken)
    expect(h.calls).toHaveLength(0)
    expect(h.step.summary().pages).toBe(0)
  })

  it('does not mistake an unrelated reader failure for unavailable', async () => {
    const h = harness(() => Promise.reject(new Error('plain failure')))
    await failureOf(improve(h, poor()))
    expect(h.step.summary().reader).toBe('not_needed')
  })
})
