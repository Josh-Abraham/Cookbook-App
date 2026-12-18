import { describe, expect, it } from 'vitest'
import { fitStage, STAGE_HEIGHT } from './fitScale'

const WINDOWS: ReadonlyArray<[number, number]> = [
  [1280, 800],
  [1440, 900],
  [1920, 1080],
  [2000, 1250],
  [800, 1200],
  [3000, 900],
]

describe('fitStage', () => {
  it('fits the whole desk inside any window', () => {
    for (const [width, height] of WINDOWS) {
      const { stageWidth, scale } = fitStage(width, height)
      expect(stageWidth * scale).toBeLessThanOrEqual(width + 1e-9)
      expect(STAGE_HEIGHT * scale).toBeLessThanOrEqual(height + 1e-9)
    }
  })

  it.each([
    [1440, 900],
    [2000, 1250],
    [1920, 1080],
  ])('fills a %i x %i window in both directions', (width, height) => {
    const { stageWidth, scale } = fitStage(width, height)
    expect(stageWidth * scale).toBeCloseTo(width)
    expect(STAGE_HEIGHT * scale).toBeCloseTo(height)
  })

  it('narrows the pages for a squarer window and widens them for a wider one', () => {
    expect(fitStage(1440, 900).pageWidth).toBeCloseTo(606)
    expect(fitStage(1920, 1080).pageWidth).toBeLessThan(684)
    expect(fitStage(1920, 1000).pageWidth).toBe(684)
  })

  it('keeps pages between 550 and 684 wide, letterboxing past that', () => {
    const tall = fitStage(800, 1200)
    expect(tall.pageWidth).toBe(550)
    expect(STAGE_HEIGHT * tall.scale).toBeLessThan(1200)
    const wide = fitStage(3000, 900)
    expect(wide.pageWidth).toBe(684)
    expect(wide.stageWidth * wide.scale).toBeLessThan(3000)
  })

  it('never scales past 1.5', () => {
    expect(fitStage(10000, 10000).scale).toBe(1.5)
  })
})
