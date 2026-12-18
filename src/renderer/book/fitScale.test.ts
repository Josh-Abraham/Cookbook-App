import { describe, expect, it } from 'vitest'
import { fitScale, STAGE_HEIGHT, STAGE_WIDTH } from './fitScale'

const WINDOWS: ReadonlyArray<[number, number]> = [
  [1280, 800],
  [1920, 1080],
]

describe('fitScale', () => {
  it('is 1 when the window is exactly the desk size', () => {
    expect(fitScale(STAGE_WIDTH, STAGE_HEIGHT)).toBe(1)
  })

  it('shrinks to the smaller of width and height', () => {
    expect(fitScale(STAGE_WIDTH / 2, 5000)).toBe(0.5)
    expect(fitScale(5000, 435)).toBe(0.5)
  })

  it('never grows past 1.5', () => {
    expect(fitScale(10000, 10000)).toBe(1.5)
  })

  it('never grows past 1.5 and reaches it exactly at 1.5 times the desk', () => {
    expect(fitScale(STAGE_WIDTH * 1.5, STAGE_HEIGHT * 1.5)).toBe(1.5)
    expect(fitScale(STAGE_WIDTH * 1.4, STAGE_HEIGHT * 1.4)).toBeCloseTo(1.4)
  })

  it.each(WINDOWS)('fits the whole desk inside a %i x %i window', (width, height) => {
    const scale = fitScale(width, height)
    expect(STAGE_WIDTH * scale).toBeLessThanOrEqual(width)
    expect(STAGE_HEIGHT * scale).toBeLessThanOrEqual(height)
  })

  it('fills a 16:9 window edge to edge instead of leaving desk at the sides', () => {
    const scale = fitScale(1920, 1080)
    expect(STAGE_WIDTH * scale).toBeGreaterThan(1920 * 0.99)
  })
})
