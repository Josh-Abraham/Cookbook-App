import { describe, expect, it } from 'vitest'
import { IMPORT_STAGES, createStageTimer } from './stageTimer'

function steppingNow(step: number): () => number {
  let current = 0
  return () => {
    const value = current
    current += step
    return value
  }
}

describe('createStageTimer', () => {
  it('records each stage separately in whole milliseconds', () => {
    const timer = createStageTimer(steppingNow(7.4))
    timer.time(IMPORT_STAGES.fetchImage, () => 'a')
    timer.time(IMPORT_STAGES.extract, () => 'b')
    expect(timer.durations()).toEqual({ fetch_image: 7, extract: 7 })
  })

  it('returns the work result and records async stages', async () => {
    const timer = createStageTimer(steppingNow(10))
    await expect(timer.timeAsync(IMPORT_STAGES.fetchImage, () => Promise.resolve(5))).resolves.toBe(5)
    expect(timer.durations()).toEqual({ fetch_image: 10 })
  })

  it('still records a stage whose work throws, and rethrows', async () => {
    const timer = createStageTimer(steppingNow(10))
    expect(() =>
      timer.time(IMPORT_STAGES.parseClipboard, () => {
        throw new Error('boom')
      }),
    ).toThrow('boom')
    await expect(timer.timeAsync(IMPORT_STAGES.fetchImage, () => Promise.reject(new Error('late')))).rejects.toThrow('late')
    expect(timer.durations()).toEqual({ parse_clipboard: 10, fetch_image: 10 })
  })

  it('keeps nested stages independent', () => {
    const timer = createStageTimer(steppingNow(10))
    timer.time(IMPORT_STAGES.fetchImage, () => timer.time(IMPORT_STAGES.extract, () => 1))
    expect(timer.durations()).toEqual({ extract: 10, fetch_image: 30 })
  })

  it('reports nothing for stages that never ran, and returns a copy', () => {
    const timer = createStageTimer(steppingNow(1))
    const before = timer.durations()
    timer.time(IMPORT_STAGES.fetchImage, () => 1)
    expect(before).toEqual({})
    expect(timer.durations()).toEqual({ fetch_image: 1 })
  })
})
